import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { auditSite } from "@/modules/outreach/audit";
import {
  COMPANY_STATUS_KEYS, DAILY_SEND_CAP, DAILY_TARGET, ELIGIBILITY_KEYS, EMAIL_VERIFICATION_KEYS, LINKEDIN_NOTE_LIMIT, LINKEDIN_STATUS_KEYS, REGION_KEYS, SOURCE_KEYS, TRACK_KEYS,
  type CompanyStatusKey, type LinkedInStatusKey, type RegionKey, type TrackKey,
} from "@/modules/outreach/constants";
import { draftSetProblems, tidySubject, emailProblems, noteProblems, templateDrafts, writeDrafts, type DraftSet } from "@/modules/outreach/copy";
import { dedupeLeads, emailAddress, emailDomain, normalizeDomain, normalizeLinkedinUrl } from "@/modules/outreach/domain";
import { detectEligibility, detectRegion } from "@/modules/outreach/eligibility";
import { findContact, isSharedInbox, NOTES_HEADING, type FoundContact } from "@/modules/outreach/enrich";
import type { ImportLead } from "@/modules/outreach/importer";
import { keywordFit, scoreFits } from "@/modules/outreach/fit";
import { FINAL_STATUSES, PENDING_MESSAGE_STATUSES, planReply, planSent, progressFor, runStatusFor, SENDING_STATUSES, type DayCounts } from "@/modules/outreach/progress";
import { isInSendWindow, nextSendSlot, scheduleBatch, timezoneFor } from "@/modules/outreach/schedule";
import { detectFocus, portfolioUrl } from "@/modules/portfolio/focus";
import { ApiError } from "@/modules/shared/api";
import { istDay, istDayStart, shiftDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { safeUrl, truncate } from "@/modules/shared/text";

const MINUTE = 60_000;
/** How long n8n holds a message it was handed before another run may take it. Longer than the longest wait between two sends. */
const CLAIM_MINUTES = 30;

const todayRange = (day = istDay()) => ({ gte: istDayStart(day), lt: istDayStart(shiftDay(day, 1)) });

// ---------- Google Sheet mirror ----------

/** Sends the changed companies to the Google Sheet hook, when one is set. The database stays the source of truth, so a failed mirror is only logged. */
export async function mirrorToSheet(event: string, companyIds: string[]) {
  const url = safeUrl(process.env.GOOGLE_SHEET_SYNC_WEBHOOK_URL);
  if (!url || !companyIds.length) return;
  try {
    const rows = await db().jobTargetCompany.findMany({
      where: { id: { in: companyIds } },
      select: { id: true, companyName: true, websiteUrl: true, targetTrack: true, region: true, roleTitle: true, status: true, progressPercent: true, siteAuditInsight: true, discoveredAt: true, approvedAt: true, initialSentAt: true, followup1SentAt: true, followup2SentAt: true, repliedAt: true, completedAt: true, contacts: { take: 1, orderBy: { createdAt: "asc" }, select: { fullName: true, role: true, workEmail: true, linkedinUrl: true, linkedinStatus: true } } },
    });
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event, rows: rows.map(({ contacts, ...c }) => ({ ...c, contact: contacts[0] ?? null })) }), signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!response.ok) log.warn("outreach.sheet_mirror_failed", { event, status: response.status });
    await response.body?.cancel().catch(() => undefined);
  } catch (error) {
    log.warn("outreach.sheet_mirror_failed", { event, error: (error as Error).message });
  }
}

// ---------- Daily run log ----------

async function countDay(day: string): Promise<DayCounts> {
  const range = todayRange(day);
  const [companiesCollected, emailsEnriched, emailsApproved, emailsSent, followupsSent, linkedinCompleted, repliesReceived, sendFailures] = await Promise.all([
    db().jobTargetCompany.count({ where: { discoveredAt: range } }),
    db().jobTargetCompany.count({ where: { enrichedAt: range } }),
    db().jobTargetCompany.count({ where: { approvedAt: range } }),
    db().jobOutreachMessage.count({ where: { stepNumber: 1, sentAt: range } }),
    db().jobOutreachMessage.count({ where: { stepNumber: { gt: 1 }, sentAt: range } }),
    db().jobDecisionMaker.count({ where: { linkedinConnectedAt: range } }),
    db().jobTargetCompany.count({ where: { repliedAt: range } }),
    db().jobOutreachMessage.count({ where: { status: "failed", updatedAt: range } }),
  ]);
  return { companiesCollected, emailsEnriched, emailsApproved, emailsSent, followupsSent, linkedinCompleted, repliesReceived, sendFailures };
}

/** Recounts one IST day from the tables and stores it. Counting again each time means a retried webhook can never count twice. */
export async function refreshRunLog(day = istDay()) {
  const counts = await countDay(day);
  const runStatus = runStatusFor(counts);
  const existing = await db().jobAutomationRunLog.findUnique({ where: { date: day }, select: { completedAt: true } });
  const completedAt = runStatus === "completed" ? existing?.completedAt ?? new Date() : null;
  await db().jobAutomationRunLog.upsert({ where: { date: day }, create: { date: day, ...counts, runStatus, completedAt }, update: { ...counts, runStatus, completedAt } });
  return { day, ...counts, runStatus };
}

// ---------- 1. Ingest leads ----------

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || undefined);
export const leadSchema = z.object({
  companyName: z.string().trim().min(1).max(160),
  websiteUrl: z.string().trim().min(3).max(500),
  targetTrack: z.enum(TRACK_KEYS).optional(),
  region: z.enum(REGION_KEYS).optional(),
  timezone: optionalText(60),
  remoteEligibility: z.enum(ELIGIBILITY_KEYS).optional(),
  source: z.enum(SOURCE_KEYS).optional(),
  roleTitle: z.string().trim().max(200).nullish().transform((v) => v ?? ""),
  jobUrl: optionalText(500),
  companySize: optionalText(40),
  daysOpen: z.number().int().min(0).max(3650).nullish().transform((v) => v ?? undefined),
  /** Read for location rules and region, never stored. */
  location: z.string().max(300).nullish().transform((v) => v ?? ""),
  /** Also kept as the company's jobDescription, for the fit score and the tailored resume. */
  description: z.string().max(20_000).nullish().transform((v) => v ?? ""),
});
export const ingestSchema = z.object({ leads: z.array(z.unknown()).max(200) });

async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return out;
}

/**
 * Saves the day's new companies. Drops listings that rule out working from India, drops every
 * domain seen before, stops at the daily target, and checks each new domain's DNS and homepage for a tip.
 */
export async function ingestLeads(rawLeads: unknown[]) {
  const invalid: string[] = [];
  const filteredOut: { companyName: string; reason: string }[] = [];
  const open: (z.infer<typeof leadSchema> & { eligibility: z.infer<typeof leadSchema>["remoteEligibility"] })[] = [];
  for (const raw of rawLeads) {
    const parsed = leadSchema.safeParse(raw);
    if (!parsed.success) {
      invalid.push(String((raw as { companyName?: unknown })?.companyName ?? "a lead with no company name"));
      continue;
    }
    const lead = parsed.data;
    const verdict = detectEligibility(`${lead.roleTitle}\n${lead.location}\n${lead.description}`);
    // An agency is pitched for overflow work, not for a listing, so location rules do not apply to it.
    if (verdict.locked && lead.targetTrack !== "agency_whitelabel") filteredOut.push({ companyName: lead.companyName, reason: verdict.reason });
    else open.push({ ...lead, eligibility: lead.remoteEligibility ?? verdict.eligibility });
  }

  const domains = open.map((l) => normalizeDomain(l.websiteUrl)).filter((d): d is string => d !== null);
  const known = await db().jobTargetCompany.findMany({ where: { websiteUrl: { in: domains } }, select: { websiteUrl: true } });
  const { fresh, duplicates, invalid: badDomains } = dedupeLeads(open, known.map((k) => k.websiteUrl));
  invalid.push(...badDomains);

  const collectedToday = await db().jobTargetCompany.count({ where: { discoveredAt: todayRange() } });
  const room = Math.max(0, DAILY_TARGET - collectedToday);
  const accepted = fresh.slice(0, room);
  const overQuota = fresh.slice(room).map((l) => l.companyName);

  const [insights, fits] = await Promise.all([
    inBatches(accepted, 5, (lead) => auditSite(lead.domain)),
    scoreFits(accepted.map((lead) => ({ roleTitle: lead.roleTitle, description: lead.description, targetTrack: lead.targetTrack ?? "startup_fulltime" }))),
  ]);
  const rows = accepted.map((lead, i) => {
    const region: RegionKey = lead.region ?? detectRegion(lead.location);
    return {
      companyName: lead.companyName, websiteUrl: lead.domain, targetTrack: lead.targetTrack ?? "startup_fulltime", region, timezone: timezoneFor(region, lead.timezone),
      remoteEligibility: lead.eligibility ?? "check_required", source: lead.source ?? "manual", roleTitle: lead.roleTitle, jobUrl: safeUrl(lead.jobUrl), companySize: lead.companySize,
      daysOpen: lead.daysOpen, siteAuditInsight: insights[i], status: "discovered" as const, progressPercent: progressFor("discovered"),
      jobDescription: lead.description.trim() ? truncate(lead.description.trim(), 8000) : null, fitScore: fits[i]?.fitScore ?? null, fitReason: fits[i]?.fitReason ?? "",
    };
  });
  // skipDuplicates covers two collector runs that arrive at the same moment.
  const created = await db().jobTargetCompany.createManyAndReturn({ data: rows, skipDuplicates: true, select: { id: true, companyName: true, websiteUrl: true, targetTrack: true, region: true, timezone: true, siteAuditInsight: true } });
  await refreshRunLog();
  await mirrorToSheet("leads_ingested", created.map((c) => c.id));
  log.info("outreach.leads_ingested", { received: rawLeads.length, accepted: created.length, duplicates: duplicates.length, filteredOut: filteredOut.length, overQuota: overQuota.length });
  return { accepted: created, duplicates, filteredOut, invalid, overQuota, collectedToday: collectedToday + created.length, dailyTarget: DAILY_TARGET };
}

// ---------- 2. Enrichment ----------

/** Companies still waiting for a contact, oldest first, for the n8n enrichment workflow. */
export const pendingEnrichment = (limit: number) =>
  db().jobTargetCompany.findMany({ where: { status: "discovered" }, orderBy: { discoveredAt: "asc" }, take: limit, select: { id: true, companyName: true, websiteUrl: true, targetTrack: true, region: true, roleTitle: true, jobUrl: true, daysOpen: true, siteAuditInsight: true } });

const draftEmail = z.object({ subjectLine: z.string().trim().min(1).max(200), emailBody: z.string().trim().min(1).max(4000) });
export const enrichmentSchema = z.object({
  companyId: z.uuid().optional(),
  websiteUrl: z.string().trim().max(500).optional(),
  contact: z.object({
    fullName: z.string().trim().max(120).default(""),
    role: z.string().trim().max(120).default(""),
    workEmail: z.email().max(254).nullish().transform((v) => v?.toLowerCase() ?? null),
    emailVerificationStatus: z.enum(EMAIL_VERIFICATION_KEYS).default("unverified"),
    linkedinUrl: z.string().trim().max(500).nullish().transform((v) => v || null),
  }),
  /** Optional. Drafts written in n8n are checked against the same rules; one that fails is replaced by the app's own. */
  drafts: z.object({ step1: draftEmail, step2: draftEmail, step3: draftEmail, linkedinConnectionNote: z.string().trim().max(600).default(""), linkedinFollowupDm: z.string().trim().max(2000).default("") }).optional(),
});

/** Saves the decision maker and the three emails plus LinkedIn note, and moves the company to "ready to approve". */
export async function saveEnrichment(input: z.infer<typeof enrichmentSchema>) {
  const domain = normalizeDomain(input.websiteUrl);
  if (!input.companyId && !domain) throw new ApiError(400, "Send companyId or websiteUrl.");
  const company = await db().jobTargetCompany.findUnique({ where: input.companyId ? { id: input.companyId } : { websiteUrl: domain! }, include: { contacts: { orderBy: { createdAt: "asc" }, take: 1 } } });
  if (!company) throw new ApiError(404, "That company is not in the pipeline. Ingest it first.");
  if (!["discovered", "enriched", "draft_ready"].includes(company.status)) throw new ApiError(409, `This company is already ${company.status}; its drafts can no longer be replaced.`);
  // "linkedin.com/in/sam" is saved with https:// so the link always opens.
  const linkedinUrl = normalizeLinkedinUrl(input.contact.linkedinUrl) ?? safeUrl(input.contact.linkedinUrl);
  if (!input.contact.workEmail && !linkedinUrl) throw new ApiError(400, "A contact needs a work email or a LinkedIn link.");

  const copyInput = { companyName: company.companyName, domain: company.websiteUrl, targetTrack: company.targetTrack, region: company.region, roleTitle: company.roleTitle, daysOpen: company.daysOpen, siteAuditInsight: company.siteAuditInsight, contactName: input.contact.fullName, sharedInbox: isSharedInbox(input.contact.workEmail), noEmail: !input.contact.workEmail, about: company.jobDescription };
  let drafts: DraftSet & { ai: boolean };
  let suppliedProblems: string[] = [];
  const supplied: DraftSet | null = input.drafts ? {
    emails: [
      { stepNumber: 1, subjectLine: tidySubject(input.drafts.step1.subjectLine), emailBody: input.drafts.step1.emailBody },
      { stepNumber: 2, subjectLine: tidySubject(input.drafts.step2.subjectLine), emailBody: input.drafts.step2.emailBody },
      { stepNumber: 3, subjectLine: tidySubject(input.drafts.step3.subjectLine), emailBody: input.drafts.step3.emailBody },
    ],
    linkedinConnectionNote: input.drafts.linkedinConnectionNote, linkedinFollowupDm: input.drafts.linkedinFollowupDm,
  } : null;
  if (supplied) suppliedProblems = [...draftSetProblems(supplied), ...(supplied.linkedinConnectionNote ? [] : ["The LinkedIn note is missing."])];
  const usedSuppliedDrafts = Boolean(supplied && !suppliedProblems.length);
  if (usedSuppliedDrafts) drafts = { ...supplied!, ai: true };
  else drafts = await writeDrafts(copyInput);

  const contactData = { fullName: input.contact.fullName, role: input.contact.role, workEmail: input.contact.workEmail, emailVerificationStatus: input.contact.emailVerificationStatus, linkedinUrl };
  const result = await db().$transaction(async (tx) => {
    const existing = company.contacts[0];
    const contact = existing ? await tx.jobDecisionMaker.update({ where: { id: existing.id }, data: contactData }) : await tx.jobDecisionMaker.create({ data: { ...contactData, companyId: company.id } });
    for (const email of drafts.emails) {
      const data = { contactId: contact.id, subjectLine: email.subjectLine, emailBody: email.emailBody, linkedinConnectionNote: email.stepNumber === 1 ? drafts.linkedinConnectionNote : "", linkedinFollowupDm: email.stepNumber === 1 ? drafts.linkedinFollowupDm : "", status: "draft" as const, scheduledSendAt: null, errorMessage: null };
      await tx.jobOutreachMessage.upsert({ where: { companyId_stepNumber: { companyId: company.id, stepNumber: email.stepNumber } }, create: { ...data, companyId: company.id, stepNumber: email.stepNumber }, update: data });
    }
    await tx.jobTargetCompany.update({ where: { id: company.id }, data: { status: "draft_ready", progressPercent: progressFor("draft_ready"), enrichedAt: company.enrichedAt ?? new Date() } });
    return contact;
  });
  await refreshRunLog();
  await mirrorToSheet("enrichment_saved", [company.id]);
  return { companyId: company.id, contactId: result.id, status: "draft_ready" as const, usedSuppliedDrafts, writtenByAi: drafts.ai, replacedBecause: suppliedProblems };
}

/**
 * Writes the drafts again for companies that are waiting for approval, keeping each contact as it is.
 * For drafts saved before the copy rules changed, which the approval check would now refuse.
 * With `onlyBroken`, a draft that already passes every rule is left alone, so hand edits survive.
 */
export async function rewriteReadyDrafts(onlyBroken = true) {
  const ready = await db().jobTargetCompany.findMany({ where: { status: "draft_ready" }, orderBy: { discoveredAt: "asc" }, take: 200, include: { contacts: { orderBy: { createdAt: "asc" }, take: 1 }, messages: true } });
  let rewritten = 0;
  let writtenByAi = 0;
  const failed: string[] = [];
  for (const company of ready) {
    const contact = company.contacts[0];
    if (!contact || (onlyBroken && !company.messages.some((m) => emailProblems(m.subjectLine, m.emailBody).length))) continue;
    try {
      const out = await saveEnrichment({ companyId: company.id, contact: { fullName: contact.fullName, role: contact.role, workEmail: contact.workEmail, emailVerificationStatus: contact.emailVerificationStatus, linkedinUrl: contact.linkedinUrl } });
      rewritten++;
      if (out.writtenByAi) writtenByAi++;
    } catch (error) {
      log.warn("outreach.rewrite_drafts_failed", { companyId: company.id, error: (error as Error).message });
      failed.push(company.companyName);
    }
  }
  return { ready: ready.length, rewritten, writtenByAi, failed };
}

// ---------- Imports: a CSV file, or the older Career OS app ----------

/**
 * Saves companies that came from a file or from another app. A domain already in the pipeline is
 * left alone, so an import can be run again safely. A company with a contact gets its drafts
 * written and goes to "Ready to approve"; one without waits for a contact.
 * With `audit`, each new domain gets the DNS and homepage check, unless the lead brings its own finding.
 */
export async function importCompanies(leads: ImportLead[], options: { audit?: boolean } = {}) {
  const domains = leads.map((l) => normalizeDomain(l.websiteUrl)).filter((d): d is string => d !== null);
  const known = await db().jobTargetCompany.findMany({ where: { websiteUrl: { in: domains } }, select: { websiteUrl: true } });
  const { fresh, duplicates, invalid } = dedupeLeads(leads, known.map((k) => k.websiteUrl));
  const [insights, fits] = await Promise.all([
    inBatches(fresh, 5, (lead) => (lead.siteAuditInsight !== undefined ? Promise.resolve(lead.siteAuditInsight) : options.audit ? auditSite(lead.domain) : Promise.resolve(null))),
    scoreFits(fresh.map((lead) => ({ roleTitle: lead.roleTitle ?? "", description: lead.description ?? null, targetTrack: "startup_fulltime" as const }))),
  ]);
  const rows = fresh.map((lead, i) => {
    const region: RegionKey = detectRegion(lead.location ?? "");
    return {
      companyName: lead.companyName.slice(0, 160), websiteUrl: lead.domain, targetTrack: "startup_fulltime" as const, region, timezone: timezoneFor(region), source: lead.source,
      roleTitle: (lead.roleTitle ?? "").slice(0, 200), jobUrl: safeUrl(lead.jobUrl), companySize: lead.companySize ?? null, siteAuditInsight: insights[i] ?? null,
      jobDescription: lead.description?.trim() ? truncate(lead.description.trim(), 8000) : null, fitScore: fits[i]?.fitScore ?? null, fitReason: fits[i]?.fitReason ?? "",
      notes: (lead.notes ?? "").slice(0, 2000), status: "discovered" as const, progressPercent: progressFor("discovered"), ...(lead.discoveredAt ? { discoveredAt: lead.discoveredAt } : {}),
    };
  });
  const created = await db().jobTargetCompany.createManyAndReturn({ data: rows, skipDuplicates: true, select: { id: true, websiteUrl: true } });
  const idByDomain = new Map(created.map((c) => [c.websiteUrl, c.id]));
  let withContact = 0;
  let withEmail = 0;
  const failed: string[] = [];
  for (const lead of fresh) {
    const companyId = idByDomain.get(lead.domain);
    if (!companyId || !lead.contact) continue;
    const { linkedinConnectedAt, ...contact } = lead.contact;
    const input = enrichmentSchema.safeParse({ companyId, contact });
    if (!input.success) { failed.push(lead.companyName); continue; }
    try {
      const saved = await saveEnrichment(input.data);
      withContact++;
      if (contact.workEmail) withEmail++;
      // A request already sent from the old app is recorded on the day it was sent, so it is never sent twice.
      if (linkedinConnectedAt) await db().jobDecisionMaker.update({ where: { id: saved.contactId }, data: { linkedinStatus: "connection_sent", linkedinConnectedAt } });
    } catch (error) {
      log.warn("outreach.import_contact_failed", { companyId, error: (error as Error).message });
      failed.push(lead.companyName);
    }
  }
  await refreshRunLog();
  await mirrorToSheet("imported", created.map((c) => c.id));
  log.info("outreach.companies_imported", { received: leads.length, created: created.length, withContact, withEmail, duplicates: duplicates.length });
  return { received: leads.length, created: created.length, withContact, withEmail, waitingForContact: created.length - withContact, duplicates: duplicates.length, invalid, failed };
}

/**
 * Adds or replaces the email address of a company's contact, then writes the drafts again so the
 * greeting matches the inbox. An address that the company's own notes list as found on its website
 * counts as verified; one typed by hand stays unverified.
 */
export async function setContactEmail(companyId: string, rawEmail: string) {
  const workEmail = z.email("That does not look like an email address.").max(254).parse(rawEmail.trim().toLowerCase());
  const company = await db().jobTargetCompany.findUniqueOrThrow({ where: { id: companyId }, select: { notes: true, contacts: { orderBy: { createdAt: "asc" }, take: 1 } } });
  const contact = company.contacts[0];
  if (!contact) throw new ApiError(409, "This company has no contact yet. Add the person first.");
  const printed = new RegExp(`(^|[\\s,:])${workEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([\\s,.]|$)`, "i").test(company.notes);
  return saveEnrichment({ companyId, contact: { fullName: contact.fullName, role: contact.role, linkedinUrl: contact.linkedinUrl, workEmail, emailVerificationStatus: printed ? "verified" : "unverified" } });
}

/**
 * Records that the first email was sent by hand, from your own mail window. The company moves on
 * like any other sent email, so it cannot be approved and sent a second time. The two follow-ups
 * stay as drafts and are not sent automatically.
 */
export async function markSentByHand(companyId: string) {
  const message = await db().jobOutreachMessage.findUnique({ where: { companyId_stepNumber: { companyId, stepNumber: 1 } }, select: { id: true, status: true, company: { select: { status: true } } } });
  if (!message) throw new ApiError(404, "This company has no first email.");
  if (message.status === "sent") return { ok: true, alreadyRecorded: true };
  if (message.company.status !== "draft_ready") throw new ApiError(409, "This company is already approved, so the scheduler will send it. Use Stop & skip if you sent it yourself.");
  return markSent({ messageId: message.id, ok: true });
}

/**
 * Looks again for a real address for contacts that were saved for LinkedIn only: the website,
 * the company's GitHub profile and web search results. When one is found it is saved and the
 * drafts are written again, so the company can be approved. Nothing is guessed.
 */
export async function findMissingEmails(limit = 40, find: typeof findContact = findContact) {
  const companies = await db().jobTargetCompany.findMany({
    where: { status: "draft_ready", contacts: { some: {} }, NOT: { contacts: { some: { workEmail: { not: null } } } } }, orderBy: { updatedAt: "asc" }, take: limit,
    select: { id: true, companyName: true, websiteUrl: true, jobUrl: true, notes: true, contacts: { orderBy: { createdAt: "asc" }, take: 1 } },
  });
  const found = await inBatches(companies, 4, (company): Promise<FoundContact | null> => find(company).catch(() => null));
  const added: { companyName: string; workEmail: string; emailSource: FoundContact["emailSource"] }[] = [];
  for (const [i, company] of companies.entries()) {
    const hit = found[i];
    const contact = company.contacts[0]!;
    if (!hit?.contact.workEmail) continue;
    try {
      const input = enrichmentSchema.parse({ companyId: company.id, contact: { fullName: contact.fullName, role: contact.role, linkedinUrl: contact.linkedinUrl, workEmail: hit.contact.workEmail, emailVerificationStatus: hit.contact.emailVerificationStatus } });
      await db().jobTargetCompany.update({ where: { id: company.id }, data: { notes: [company.notes.split(NOTES_HEADING)[0]!.trim(), hit.notes].filter(Boolean).join("\n\n").slice(0, 2000) } });
      await saveEnrichment(input);
      added.push({ companyName: company.companyName, workEmail: hit.contact.workEmail, emailSource: hit.emailSource });
    } catch (error) {
      log.warn("outreach.find_missing_email_failed", { companyId: company.id, error: (error as Error).message });
    }
  }
  log.info("outreach.missing_emails_checked", { checked: companies.length, added: added.length });
  return { checked: companies.length, added, stillWithout: companies.length - added.length };
}

/** How many companies waiting for approval have a contact with no email address. */
export const countWithoutEmail = () => db().jobTargetCompany.count({ where: { status: "draft_ready", contacts: { some: {} }, NOT: { contacts: { some: { workEmail: { not: null } } } } } });

/**
 * Writes the LinkedIn connection note and follow-up DM again, in the current wording, for everyone
 * who has not been sent a request yet. The emails are not touched. Notes for requests already
 * sent stay as they were, so the record matches what the person received.
 */
export async function rewriteLinkedInNotes() {
  const contacts = await db().jobDecisionMaker.findMany({
    where: { linkedinStatus: "pending", company: { status: { notIn: ["skipped", "completed_closed"] } } }, take: 500,
    select: { fullName: true, workEmail: true, company: { select: { companyName: true, websiteUrl: true, targetTrack: true, region: true, roleTitle: true, daysOpen: true, siteAuditInsight: true, jobDescription: true, messages: { where: { stepNumber: 1 }, select: { id: true, linkedinConnectionNote: true, linkedinFollowupDm: true } } } } },
  });
  let rewritten = 0;
  for (const contact of contacts) {
    const { messages, ...company } = contact.company;
    const message = messages[0];
    if (!message) continue;
    const fresh = templateDrafts({ companyName: company.companyName, domain: company.websiteUrl, targetTrack: company.targetTrack, region: company.region, roleTitle: company.roleTitle, daysOpen: company.daysOpen, siteAuditInsight: company.siteAuditInsight, contactName: contact.fullName, sharedInbox: isSharedInbox(contact.workEmail), noEmail: !contact.workEmail, about: company.jobDescription });
    if (fresh.linkedinConnectionNote === message.linkedinConnectionNote && fresh.linkedinFollowupDm === message.linkedinFollowupDm) continue;
    await db().jobOutreachMessage.update({ where: { id: message.id }, data: { linkedinConnectionNote: fresh.linkedinConnectionNote, linkedinFollowupDm: fresh.linkedinFollowupDm } });
    rewritten++;
  }
  return { checked: contacts.length, rewritten };
}

/** How many companies waiting for approval hold a draft that breaks the current copy rules. */
export async function countBrokenDrafts() {
  const messages = await db().jobOutreachMessage.findMany({ where: { company: { status: "draft_ready" } }, select: { companyId: true, subjectLine: true, emailBody: true }, take: 600 });
  return new Set(messages.filter((m) => emailProblems(m.subjectLine, m.emailBody).length).map((m) => m.companyId)).size;
}

// ---------- Free enrichment: YC page and company website ----------

/**
 * Looks up a contact for the companies still waiting for one, using only public pages (see enrich.ts),
 * and writes their drafts. A company nothing was found for goes to the back of the line, so the same
 * few never block the rest.
 */
export async function autoEnrichWaiting(limit = 25, find: typeof findContact = findContact) {
  const waiting = await db().jobTargetCompany.findMany({ where: { status: "discovered" }, orderBy: { updatedAt: "asc" }, take: limit, select: { id: true, companyName: true, websiteUrl: true, jobUrl: true, roleTitle: true, remoteEligibility: true, notes: true, targetTrack: true, jobDescription: true } });
  // The lookups run five at a time; the saves run one by one, because each one recounts the day.
  const found = await inBatches(waiting, 5, (company): Promise<FoundContact | null> => find(company).catch(() => null));
  // What the YC page says about the company and its open role is new information, so the fit is scored again from it.
  const described = waiting.map((company, i) => {
    const hit = found[i];
    const jobDescription = company.jobDescription ?? hit?.description ?? null;
    return { roleTitle: company.roleTitle || hit?.role?.roleTitle || "", description: jobDescription, targetTrack: company.targetTrack, fresh: Boolean(hit && jobDescription && !company.jobDescription) };
  });
  const fits = await scoreFits(described.map((d) => (d.fresh ? d : { ...d, roleTitle: "", description: null })));
  const enriched: { companyId: string; companyName: string; contactName: string; workEmail: string | null; emailSource: FoundContact["emailSource"]; hasLinkedin: boolean }[] = [];
  const stillWaiting: { companyName: string; reason: string }[] = [];
  for (const [i, company] of waiting.entries()) {
    const hit = found[i];
    const input = hit ? enrichmentSchema.safeParse({ companyId: company.id, contact: hit.contact }) : null;
    if (!hit || !input?.success) {
      await db().jobTargetCompany.updateMany({ where: { id: company.id, status: "discovered" }, data: { updatedAt: new Date() } });
      stillWaiting.push({ companyName: company.companyName, reason: company.jobUrl?.includes("ycombinator.com") ? "No founder with a LinkedIn link on the YC page, and no address on the website." : "No address on the website, and no YC page to read founders from." });
      continue;
    }
    try {
      const notes = [company.notes.split(NOTES_HEADING)[0]!.trim(), hit.notes].filter(Boolean).join("\n\n").slice(0, 2000);
      // The role is set before the drafts are written, so the pitch can name it.
      await db().jobTargetCompany.update({ where: { id: company.id }, data: {
        notes,
        ...(hit.role && !company.roleTitle ? { roleTitle: hit.role.roleTitle } : {}),
        ...(hit.role && company.remoteEligibility === "check_required" ? { remoteEligibility: hit.role.eligibility } : {}),
        ...(described[i]!.fresh ? { jobDescription: described[i]!.description, ...(fits[i] ? fits[i] : {}) } : {}),
      } });
      await saveEnrichment(input.data);
      enriched.push({ companyId: company.id, companyName: company.companyName, contactName: hit.contact.fullName, workEmail: hit.contact.workEmail, emailSource: hit.emailSource, hasLinkedin: Boolean(hit.contact.linkedinUrl) });
    } catch (error) {
      log.warn("outreach.auto_enrich_failed", { companyId: company.id, error: (error as Error).message });
      stillWaiting.push({ companyName: company.companyName, reason: error instanceof ApiError ? error.message : "The contact was found, but saving it failed. Try again." });
    }
  }
  const remaining = await db().jobTargetCompany.count({ where: { status: "discovered" } });
  log.info("outreach.auto_enriched", { checked: waiting.length, enriched: enriched.length, remaining });
  return { checked: waiting.length, enriched, stillWaiting, remaining };
}

// ---------- Approval ----------

/**
 * Approves ready drafts and gives each first email a send time in its company's local morning.
 * With no ids it approves everything that is ready, up to what is left of today's limit.
 */
export async function approveCompanies(ids?: string[], now = new Date()) {
  const approvedToday = await db().jobTargetCompany.count({ where: { approvedAt: todayRange() } });
  const room = Math.max(0, DAILY_TARGET - approvedToday);
  const ready = await db().jobTargetCompany.findMany({
    where: { status: "draft_ready", ...(ids ? { id: { in: ids } } : {}) }, orderBy: { discoveredAt: "asc" }, take: 200,
    include: { contacts: { orderBy: { createdAt: "asc" }, take: 1 }, messages: { orderBy: { stepNumber: "asc" } } },
  });
  const skipped: { companyName: string; reason: string }[] = [];
  const approvable = ready.filter((c) => {
    const contact = c.contacts[0];
    const first = c.messages.find((m) => m.stepNumber === 1);
    const reason = !contact?.workEmail ? "No work email yet. Use the LinkedIn queue, or add an email."
      : contact.emailVerificationStatus === "bounced" ? "The email address bounced."
        : !first ? "The first email is missing."
          : c.messages.flatMap((m) => emailProblems(m.subjectLine, m.emailBody))[0];
    if (reason) skipped.push({ companyName: c.companyName, reason });
    return !reason;
  });
  const chosen = approvable.slice(0, room);
  for (const c of approvable.slice(room)) skipped.push({ companyName: c.companyName, reason: `Today's limit of ${DAILY_TARGET} approvals is reached. Approve it tomorrow.` });
  if (ids && !chosen.length && skipped.length) throw new ApiError(409, skipped[0]!.reason);

  // Queue behind first emails that already hold a slot in the same timezone.
  const queued = await db().jobOutreachMessage.findMany({ where: { stepNumber: 1, status: "scheduled", scheduledSendAt: { gt: now } }, select: { scheduledSendAt: true, company: { select: { timezone: true } } } });
  const busyUntil: Record<string, Date> = {};
  for (const q of queued) if (q.scheduledSendAt && (busyUntil[q.company.timezone]?.getTime() ?? 0) < q.scheduledSendAt.getTime()) busyUntil[q.company.timezone] = q.scheduledSendAt;
  const times = scheduleBatch(chosen.map((c) => ({ id: c.id, timezone: c.timezone })), now, Math.random, busyUntil);

  const approved: { id: string; companyName: string; scheduledSendAt: Date; timezone: string }[] = [];
  for (const c of chosen) {
    const scheduledSendAt = times.get(c.id)!;
    await db().$transaction([
      db().jobTargetCompany.update({ where: { id: c.id }, data: { status: "approved", progressPercent: progressFor("approved"), approvedAt: now } }),
      db().jobOutreachMessage.updateMany({ where: { companyId: c.id, stepNumber: 1 }, data: { status: "scheduled", scheduledSendAt, claimedAt: null, errorMessage: null } }),
      db().jobOutreachMessage.updateMany({ where: { companyId: c.id, stepNumber: { gt: 1 } }, data: { status: "approved", scheduledSendAt: null } }),
    ]);
    approved.push({ id: c.id, companyName: c.companyName, scheduledSendAt, timezone: c.timezone });
  }
  if (approved.length) {
    await refreshRunLog();
    await mirrorToSheet("approved", approved.map((a) => a.id));
  }
  return { approved, skipped, approvedToday: approvedToday + approved.length, dailyTarget: DAILY_TARGET };
}

// ---------- 3. Due sends ----------

/**
 * The emails n8n should send right now. Each one is claimed, so two overlapping runs cannot both
 * send it. An email whose morning window has passed is moved to the next one instead of going out late.
 */
export async function dueSends(limit: number, now = new Date()) {
  const [newToday, allToday] = await Promise.all([
    db().jobOutreachMessage.count({ where: { stepNumber: 1, sentAt: todayRange() } }),
    db().jobOutreachMessage.count({ where: { sentAt: todayRange() } }),
  ]);
  const staleClaim = new Date(now.getTime() - CLAIM_MINUTES * MINUTE);
  const due = await db().jobOutreachMessage.findMany({
    where: { status: "scheduled", scheduledSendAt: { lte: now }, OR: [{ claimedAt: null }, { claimedAt: { lt: staleClaim } }], company: { status: { in: SENDING_STATUSES } } },
    orderBy: { scheduledSendAt: "asc" }, take: 60,
    include: { company: { select: { id: true, companyName: true, websiteUrl: true, timezone: true, loomVideoUrl: true, roleTitle: true, jobDescription: true } }, contact: { select: { fullName: true, workEmail: true, emailVerificationStatus: true } } },
  });
  // Claims still held by a run that is in the middle of sending count against the caps too.
  const inFlight = await db().jobOutreachMessage.findMany({ where: { status: "scheduled", claimedAt: { gte: staleClaim } }, select: { stepNumber: true } });
  let newLeft = DAILY_TARGET - newToday - inFlight.filter((m) => m.stepNumber === 1).length;
  let allLeft = DAILY_SEND_CAP - allToday - inFlight.length;
  const messages = [];
  let rescheduled = 0;
  for (const m of due) {
    if (messages.length >= limit) break;
    if (!m.contact.workEmail || m.contact.emailVerificationStatus === "bounced") {
      await db().jobOutreachMessage.update({ where: { id: m.id }, data: { status: "failed", errorMessage: m.contact.workEmail ? "The address bounced earlier." : "The contact has no email address." } });
      continue;
    }
    if (!isInSendWindow(now, m.company.timezone)) {
      await db().jobOutreachMessage.update({ where: { id: m.id }, data: { scheduledSendAt: new Date(nextSendSlot(now, m.company.timezone).getTime() + Math.round((1 + Math.random() * 20) * MINUTE)) } });
      rescheduled++;
      continue;
    }
    if (allLeft <= 0 || (m.stepNumber === 1 && newLeft <= 0)) continue;
    const claimed = await db().jobOutreachMessage.updateMany({ where: { id: m.id, status: "scheduled", OR: [{ claimedAt: null }, { claimedAt: { lt: staleClaim } }] }, data: { claimedAt: now } });
    if (!claimed.count) continue;
    allLeft--;
    if (m.stepNumber === 1) newLeft--;
    const loom = m.stepNumber === 1 && m.company.loomVideoUrl ? `\n\n60-sec walkthrough: ${m.company.loomVideoUrl}` : "";
    const portfolio = m.stepNumber === 1 ? firstEmailPortfolioLine(m.company) : "";
    messages.push({ messageId: m.id, companyId: m.company.id, companyName: m.company.companyName, stepNumber: m.stepNumber, to: m.contact.workEmail, toName: m.contact.fullName, subject: m.subjectLine, body: `${m.emailBody}${portfolio}${loom}`, timezone: m.company.timezone, scheduledSendAt: m.scheduledSendAt });
  }
  return { messages, rescheduled, sentToday: allToday, newCompaniesToday: newToday, dailyTarget: DAILY_TARGET, dailySendCap: DAILY_SEND_CAP };
}

/** The line added under the first email: the portfolio page angled at this role. Empty until PORTFOLIO_PUBLIC_URL is set. */
export function firstEmailPortfolioLine(company: { roleTitle: string; jobDescription: string | null }, base: string | undefined = process.env.PORTFOLIO_PUBLIC_URL) {
  const url = portfolioUrl(detectFocus(company.roleTitle, company.jobDescription ?? ""), base);
  return url ? `\n\nMy work: ${url}` : "";
}

// ---------- 4. Mark sent ----------

export const markSentSchema = z.object({ messageId: z.uuid(), ok: z.boolean().default(true), error: z.string().max(1000).optional(), sentAt: z.iso.datetime({ offset: true }).optional() });

/** Records one email as sent (or failed), moves the company forward and puts the follow-ups on the calendar. Safe to call twice. */
export async function markSent(input: z.infer<typeof markSentSchema>) {
  const message = await db().jobOutreachMessage.findUnique({ where: { id: input.messageId }, include: { company: { include: { messages: { select: { id: true, stepNumber: true, status: true } } } } } });
  if (!message) throw new ApiError(404, "That message does not exist.");
  if (message.status === "sent") return { ok: true, alreadyRecorded: true, companyStatus: message.company.status, progressPercent: message.company.progressPercent };
  if (!input.ok) {
    await db().jobOutreachMessage.update({ where: { id: message.id }, data: { status: "failed", claimedAt: null, errorMessage: (input.error ?? "The mail server refused the message.").slice(0, 1000) } });
    await refreshRunLog();
    return { ok: true, recordedFailure: true, companyStatus: message.company.status, progressPercent: message.company.progressPercent };
  }
  const sentAt = input.sentAt ? new Date(input.sentAt) : new Date();
  const plan = planSent({ stepNumber: message.stepNumber, companyStatus: message.company.status, timezone: message.company.timezone, sentAt, messages: message.company.messages });
  await db().$transaction([
    db().jobOutreachMessage.update({ where: { id: message.id }, data: { status: "sent", sentAt, claimedAt: null, errorMessage: null } }),
    ...(plan.company ? [db().jobTargetCompany.update({ where: { id: message.companyId }, data: { status: plan.company.status, progressPercent: plan.company.progressPercent, [plan.company.timestamp]: sentAt } })] : []),
    ...plan.schedule.map((s) => db().jobOutreachMessage.update({ where: { id: s.id }, data: { status: "scheduled", scheduledSendAt: s.scheduledSendAt } })),
  ]);
  await refreshRunLog();
  await mirrorToSheet("email_sent", [message.companyId]);
  return { ok: true, companyStatus: plan.company?.status ?? message.company.status, progressPercent: plan.company?.progressPercent ?? message.company.progressPercent, followUpsScheduled: plan.schedule };
}

// ---------- 5. Replies and status ----------

/** Stops every email that has not gone out and moves the company to `status`. */
async function closeOut(companyId: string, status: CompanyStatusKey, extra: Prisma.JobTargetCompanyUpdateInput = {}) {
  const messages = await db().jobOutreachMessage.findMany({ where: { companyId }, select: { id: true, stepNumber: true, status: true } });
  const { cancel } = planReply(messages);
  await db().$transaction([
    db().jobOutreachMessage.updateMany({ where: { id: { in: cancel }, status: { in: PENDING_MESSAGE_STATUSES } }, data: { status: "cancelled", scheduledSendAt: null, claimedAt: null } }),
    db().jobTargetCompany.update({ where: { id: companyId }, data: { status, progressPercent: progressFor(status), ...extra } }),
  ]);
  return cancel.length;
}

export const markRepliedSchema = z.object({ companyId: z.uuid().optional(), fromEmail: z.string().trim().max(400).optional(), websiteUrl: z.string().trim().max(500).optional() });

/**
 * A reply arrived. The company is found by id, by the contact's address, or by the sender's
 * domain, and only among companies that were actually emailed. All remaining follow-ups stop at once.
 */
export async function markReplied(input: z.infer<typeof markRepliedSchema>) {
  const emailed = { initialSentAt: { not: null } } as const;
  const address = emailAddress(input.fromEmail);
  const domain = normalizeDomain(input.websiteUrl) ?? emailDomain(input.fromEmail);
  // "mail.acme.com" also belongs to the company stored as "acme.com".
  const parents = domain ? domain.split(".").map((_, i, parts) => parts.slice(i).join(".")).filter((d) => d.includes(".")) : [];
  const company =
    (input.companyId ? await db().jobTargetCompany.findUnique({ where: { id: input.companyId } }) : null) ??
    (address ? await db().jobTargetCompany.findFirst({ where: { ...emailed, contacts: { some: { workEmail: address } } }, orderBy: { initialSentAt: "desc" } }) : null) ??
    (parents.length ? await db().jobTargetCompany.findFirst({ where: { ...emailed, websiteUrl: { in: parents } } }) : null);
  if (!company) return { matched: false as const };
  if (FINAL_STATUSES.includes(company.status)) return { matched: true as const, companyId: company.id, companyName: company.companyName, alreadyRecorded: true, cancelled: 0 };
  const cancelled = await closeOut(company.id, "replied", { repliedAt: new Date() });
  await refreshRunLog();
  await mirrorToSheet("replied", [company.id]);
  log.info("outreach.reply_recorded", { companyId: company.id, cancelled });
  return { matched: true as const, companyId: company.id, companyName: company.companyName, status: "replied" as const, progressPercent: progressFor("replied"), cancelled };
}

export const statusSchema = z.object({ status: z.enum(["replied", "interview_booked", "completed_closed", "skipped"]), notes: z.string().trim().max(2000).optional() });

/** The dashboard's manual moves: a reply the detector missed, an interview, a closed outcome, or a skip. Each one stops pending emails. */
export async function setCompanyStatus(id: string, input: z.infer<typeof statusSchema>) {
  const company = await db().jobTargetCompany.findUniqueOrThrow({ where: { id }, select: { repliedAt: true, completedAt: true } });
  const now = new Date();
  const cancelled = await closeOut(id, input.status, {
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.status !== "skipped" && !company.repliedAt ? { repliedAt: now } : {}),
    ...(input.status === "completed_closed" || input.status === "skipped" ? { completedAt: company.completedAt ?? now } : {}),
  });
  await refreshRunLog();
  await mirrorToSheet(`status_${input.status}`, [id]);
  return { ok: true, status: input.status, progressPercent: progressFor(input.status), cancelled };
}

// ---------- Editing drafts ----------

export const messagePatchSchema = z.object({
  subjectLine: z.string().trim().min(1).max(200).optional(),
  emailBody: z.string().trim().min(1).max(4000).optional(),
  linkedinConnectionNote: z.string().trim().max(LINKEDIN_NOTE_LIMIT, `Keep the LinkedIn note to ${LINKEDIN_NOTE_LIMIT} characters.`).optional(),
  linkedinFollowupDm: z.string().trim().max(2000).optional(),
  /** Stored on the company and added under the first email. An empty string removes it. */
  loomVideoUrl: z.string().trim().max(500).optional(),
  /** Puts a failed email back in the queue for the next morning window. */
  retry: z.literal(true).optional(),
});

export async function updateMessage(id: string, input: z.infer<typeof messagePatchSchema>, now = new Date()) {
  const message = await db().jobOutreachMessage.findUniqueOrThrow({ where: { id }, include: { company: { select: { id: true, timezone: true, status: true } } } });
  if (input.retry) {
    if (message.status !== "failed") throw new ApiError(409, "Only a failed email can be retried.");
    if (!SENDING_STATUSES.includes(message.company.status)) throw new ApiError(409, "This company is no longer being emailed.");
    await db().jobOutreachMessage.update({ where: { id }, data: { status: "scheduled", errorMessage: null, claimedAt: null, scheduledSendAt: new Date(nextSendSlot(now, message.company.timezone).getTime() + Math.round((2 + Math.random() * 10) * MINUTE)) } });
    await refreshRunLog();
    return { ok: true };
  }
  const editsText = input.subjectLine !== undefined || input.emailBody !== undefined || input.linkedinConnectionNote !== undefined || input.linkedinFollowupDm !== undefined;
  if (editsText && !PENDING_MESSAGE_STATUSES.includes(message.status)) throw new ApiError(409, `This email is already ${message.status} and can no longer be edited.`);
  const subjectLine = input.subjectLine !== undefined ? tidySubject(input.subjectLine) : message.subjectLine;
  const emailBody = input.emailBody ?? message.emailBody;
  const problem = [...(input.subjectLine !== undefined || input.emailBody !== undefined ? emailProblems(subjectLine, emailBody) : []), ...(input.linkedinConnectionNote ? noteProblems(input.linkedinConnectionNote) : [])][0];
  if (problem) throw new ApiError(400, problem);
  let loomVideoUrl: string | null | undefined;
  if (input.loomVideoUrl !== undefined) {
    loomVideoUrl = input.loomVideoUrl ? safeUrl(input.loomVideoUrl) : null;
    if (input.loomVideoUrl && !loomVideoUrl) throw new ApiError(400, "The video link must start with https://");
  }
  await db().$transaction([
    db().jobOutreachMessage.update({ where: { id }, data: { subjectLine, emailBody, linkedinConnectionNote: input.linkedinConnectionNote, linkedinFollowupDm: input.linkedinFollowupDm } }),
    ...(loomVideoUrl !== undefined ? [db().jobTargetCompany.update({ where: { id: message.company.id }, data: { loomVideoUrl } })] : []),
  ]);
  return { ok: true };
}

// ---------- LinkedIn queue ----------

export const linkedinSchema = z.object({ status: z.enum(LINKEDIN_STATUS_KEYS) });

/** Records what you did by hand on LinkedIn. Nothing here ever touches LinkedIn itself. */
export async function setLinkedInProgress(contactId: string, status: LinkedInStatusKey) {
  const contact = await db().jobDecisionMaker.findUniqueOrThrow({ where: { id: contactId }, select: { companyId: true, linkedinConnectedAt: true, linkedinDmSentAt: true, company: { select: { status: true } } } });
  const now = new Date();
  await db().jobDecisionMaker.update({
    where: { id: contactId },
    data: status === "pending" ? { linkedinStatus: status, linkedinConnectedAt: null, linkedinDmSentAt: null } : {
      linkedinStatus: status,
      // The day the request went out is the day it counts towards the 20.
      linkedinConnectedAt: contact.linkedinConnectedAt ?? now,
      ...(status === "dm_sent" || status === "replied" ? { linkedinDmSentAt: contact.linkedinDmSentAt ?? now } : {}),
    },
  });
  // A reply on LinkedIn is a reply: the emails stop too.
  let cancelled = 0;
  if (status === "replied" && !FINAL_STATUSES.includes(contact.company.status)) cancelled = await closeOut(contact.companyId, "replied", { repliedAt: now });
  const day = await refreshRunLog();
  await mirrorToSheet(`linkedin_${status}`, [contact.companyId]);
  return { ok: true, linkedinStatus: status, linkedinDoneToday: day.linkedinCompleted, dailyTarget: DAILY_TARGET, cancelled };
}

// ---------- Dashboard ----------

export async function getDashboard(now = new Date()) {
  const [today, funnel, nextSend, scheduled, readyCount] = await Promise.all([
    refreshRunLog(),
    db().jobTargetCompany.groupBy({ by: ["status"], _count: true }),
    db().jobOutreachMessage.findFirst({ where: { status: "scheduled", scheduledSendAt: { not: null }, company: { status: { in: SENDING_STATUSES } } }, orderBy: { scheduledSendAt: "asc" }, select: { scheduledSendAt: true, stepNumber: true, company: { select: { companyName: true, timezone: true } } } }),
    db().jobOutreachMessage.findMany({ where: { status: "scheduled", scheduledSendAt: { gte: now, lt: new Date(now.getTime() + 2 * 86_400_000) } }, select: { scheduledSendAt: true, company: { select: { timezone: true } } }, take: 500 }),
    db().jobTargetCompany.count({ where: { status: "draft_ready" } }),
  ]);
  const byTimezone = new Map<string, { timezone: string; queued: number; next: Date }>();
  for (const m of scheduled) {
    const entry = byTimezone.get(m.company.timezone) ?? { timezone: m.company.timezone, queued: 0, next: m.scheduledSendAt! };
    entry.queued++;
    if (m.scheduledSendAt! < entry.next) entry.next = m.scheduledSendAt!;
    byTimezone.set(m.company.timezone, entry);
  }
  return {
    today,
    dailyTarget: DAILY_TARGET,
    readyToApprove: readyCount,
    funnel: Object.fromEntries(COMPANY_STATUS_KEYS.map((s) => [s, funnel.find((f) => f.status === s)?._count ?? 0])) as Record<CompanyStatusKey, number>,
    nextSend: nextSend ? { at: nextSend.scheduledSendAt!, stepNumber: nextSend.stepNumber, companyName: nextSend.company.companyName, timezone: nextSend.company.timezone } : null,
    sendSchedule: [...byTimezone.values()].sort((a, b) => a.next.getTime() - b.next.getTime()),
    n8nConfigured: Boolean(process.env.N8N_API_KEY),
    collectorConfigured: Boolean(process.env.N8N_WEBHOOK_BASE_URL && process.env.N8N_API_KEY),
    sheetMirror: Boolean(safeUrl(process.env.GOOGLE_SHEET_SYNC_WEBHOOK_URL)),
  };
}

const companyInclude = { contacts: { orderBy: { createdAt: "asc" }, take: 1 }, messages: { orderBy: { stepNumber: "asc" } } } satisfies Prisma.JobTargetCompanyInclude;
export type CompanyWithDetail = Prisma.JobTargetCompanyGetPayload<{ include: typeof companyInclude }>;

/**
 * Gives a keyword score to companies saved before scoring existed, or whose role was filled in later.
 * It reads only what is already stored, so it is quick enough to run when the page loads.
 */
export async function ensureFitScores() {
  const unscored = await db().jobTargetCompany.findMany({ where: { fitScore: null, OR: [{ roleTitle: { not: "" } }, { jobDescription: { not: null } }] }, take: 200, select: { id: true, roleTitle: true, jobDescription: true, targetTrack: true } });
  for (const company of unscored) {
    const fit = keywordFit({ roleTitle: company.roleTitle, description: company.jobDescription, targetTrack: company.targetTrack });
    if (fit) await db().jobTargetCompany.updateMany({ where: { id: company.id, fitScore: null }, data: fit });
  }
  return unscored.length;
}

export type CompanyFilter = { targetTrack?: TrackKey; region?: RegionKey; status?: CompanyStatusKey | CompanyStatusKey[]; /** One of the size labels, or "unknown" for companies with no size. */ companySize?: string; search?: string; take?: number; skip?: number };

export async function listCompanies(filter: CompanyFilter = {}) {
  const where: Prisma.JobTargetCompanyWhereInput = {
    targetTrack: filter.targetTrack, region: filter.region,
    status: Array.isArray(filter.status) ? { in: filter.status } : filter.status,
    ...(filter.companySize ? { companySize: filter.companySize === "unknown" ? null : filter.companySize } : {}),
    ...(filter.search ? { OR: [{ companyName: { contains: filter.search, mode: "insensitive" } }, { websiteUrl: { contains: filter.search.toLowerCase() } }, { roleTitle: { contains: filter.search, mode: "insensitive" } }, { contacts: { some: { OR: [{ fullName: { contains: filter.search, mode: "insensitive" } }, { workEmail: { contains: filter.search.toLowerCase() } }] } } }] } : {}),
  };
  const [items, total] = await Promise.all([
    db().jobTargetCompany.findMany({ where, orderBy: [{ fitScore: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }], take: Math.min(filter.take ?? 50, 100), skip: filter.skip ?? 0, include: companyInclude }),
    db().jobTargetCompany.count({ where }),
  ]);
  return { items, total };
}

/** Contacts to reach by hand on LinkedIn, oldest first: today's to-do list, then people who still need a follow-up DM. */
export async function linkedInQueue() {
  const include = { company: { select: { id: true, companyName: true, websiteUrl: true, roleTitle: true, status: true, fitScore: true, fitReason: true, messages: { where: { stepNumber: 1 }, select: { id: true, linkedinConnectionNote: true, linkedinFollowupDm: true } } } } } satisfies Prisma.JobDecisionMakerInclude;
  const active = { status: { notIn: ["discovered", "skipped", "completed_closed"] as CompanyStatusKey[] } };
  const [doneToday, todo, followUps] = await Promise.all([
    db().jobDecisionMaker.count({ where: { linkedinConnectedAt: todayRange() } }),
    db().jobDecisionMaker.findMany({ where: { linkedinStatus: "pending", linkedinUrl: { not: null }, company: active }, orderBy: { createdAt: "asc" }, take: DAILY_TARGET, include }),
    db().jobDecisionMaker.findMany({ where: { linkedinStatus: { in: ["connection_sent", "connected"] }, company: active }, orderBy: { linkedinConnectedAt: "desc" }, take: 60, include }),
  ]);
  return { doneToday, left: Math.max(0, DAILY_TARGET - doneToday), todo: todo.slice(0, Math.max(0, DAILY_TARGET - doneToday)), followUps };
}
export type LinkedInQueueItem = Awaited<ReturnType<typeof linkedInQueue>>["todo"][number];

export const runHistory = (days = 30) => db().jobAutomationRunLog.findMany({ orderBy: { date: "desc" }, take: days });

// ---------- Trigger n8n ----------

/** Starts the n8n collector workflow now, through its webhook. */
export async function triggerCollector() {
  const base = process.env.N8N_WEBHOOK_BASE_URL?.trim().replace(/\/+$/, "");
  const secret = process.env.N8N_API_KEY;
  if (!base || !secret) throw new ApiError(503, "n8n is not connected. Set N8N_WEBHOOK_BASE_URL and N8N_API_KEY in .env, then restart.");
  const url = `${/\/webhook(-test)?$/.test(base) ? base : `${base}/webhook`}/job-outreach-collect`;
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-n8n-secret": secret }, body: JSON.stringify({ requestedAt: new Date().toISOString() }), signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch {
    throw new ApiError(502, "Could not reach n8n. Check that it is running and that N8N_WEBHOOK_BASE_URL is right.");
  }
  await response.body?.cancel().catch(() => undefined);
  if (response.status === 404) throw new ApiError(502, "n8n answered, but the collector workflow is not active. Import 01-daily-startup-and-agency-collector.json and switch it on.");
  if (!response.ok) throw new ApiError(502, `n8n answered with HTTP ${response.status}.`);
  return { ok: true, started: true };
}
