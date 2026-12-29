import assert from "node:assert/strict";
import { test } from "node:test";
import { gatherFacts, pickInsight, readPage, type AuditFacts } from "@/modules/outreach/audit";
import { COMPANY_STATUS_KEYS, DAILY_TARGET, EMAIL_WORD_LIMIT, LINKEDIN_NOTE_LIMIT, REGION_KEYS, TRACK_KEYS, wordCount } from "@/modules/outreach/constants";
import { casualSubject, COPY_RULES, draftSetProblems, emailProblems, frictionLine, PROOF, templateDrafts, wantsRetainer, type CopyInput } from "@/modules/outreach/copy";
import { dedupeLeads, emailAddress, emailDomain, normalizeDomain } from "@/modules/outreach/domain";
import { detectEligibility, detectRegion } from "@/modules/outreach/eligibility";
import { planReply, planSent, progressFor, runStatusFor, STATUS_PROGRESS } from "@/modules/outreach/progress";
import { followUpSlot, isInSendWindow, localTime, nextSendSlot, REGION_TIMEZONE, scheduleBatch, timezoneFor, zonedToUtc } from "@/modules/outreach/schedule";
import { longSentences, soundsStiff } from "@/modules/shared/tone";

const MINUTE = 60_000;

// ---------- US-only role filtering ----------

test("listings that rule out working from India are filtered out", () => {
  for (const text of [
    "Forward Deployed Engineer. Remote (US only).",
    "AI Engineer - US-only, W2 required, no C2C",
    "Full-Stack Developer. Must be authorized to work in the United States.",
    "Growth Engineer. Candidates must be based in the UK.",
    "Backend Engineer, remote. W-2 employment only.",
    "Solutions Engineer. US citizenship and an active security clearance required.",
    "AI Automation Engineer. Remote (USA)",
    "Engineer. We are unable to sponsor visas; must reside in the US.",
  ]) assert.equal(detectEligibility(text).locked, true, text);
});

test("open listings are kept and labelled by how someone abroad can be hired", () => {
  assert.deepEqual(pick(detectEligibility("Forward Deployed Engineer. Remote, work from anywhere.")), { eligibility: "worldwide_confirmed", locked: false });
  assert.deepEqual(pick(detectEligibility("AI Engineer. We hire internationally through Deel.")), { eligibility: "eor_signal", locked: false });
  assert.deepEqual(pick(detectEligibility("Growth/SEO Engineer, open to contractors, 20 hrs a week.")), { eligibility: "contractor_friendly", locked: false });
  assert.deepEqual(pick(detectEligibility("Full-Stack Developer. Remote.")), { eligibility: "check_required", locked: false });
  // A company that says where it is based, without a rule about where you must live, stays open.
  assert.equal(detectEligibility("Our team is based in San Francisco and London. Remote friendly.").locked, false);
});

test("a worldwide statement beats a location line, but never a W2 or citizenship rule", () => {
  assert.equal(detectEligibility("Remote (US) or anywhere in the world via Deel.").locked, false);
  assert.equal(detectEligibility("Worldwide remote. W2 only.").locked, true);
  assert.equal(detectEligibility("Global remote team. US citizens only.").locked, true);
});

const pick = ({ eligibility, locked }: { eligibility: string; locked: boolean }) => ({ eligibility, locked });

// ---------- Domain deduplication ----------

test("every spelling of a website becomes the same bare domain", () => {
  for (const raw of ["https://www.Acme.com/careers?utm=x", "acme.com", "HTTP://ACME.COM/", "www.acme.com", "https://acme.com.", "  acme.com/jobs/123#apply "]) assert.equal(normalizeDomain(raw), "acme.com", raw);
  assert.equal(normalizeDomain("https://app.acme.co.uk/x"), "app.acme.co.uk");
});

test("job boards, profiles and non-domains are never used as a company's domain", () => {
  for (const raw of ["https://boards.greenhouse.io/acme", "https://jobs.lever.co/acme", "https://www.linkedin.com/company/acme", "https://wellfound.com/company/acme", "https://x.com/acme", "https://www.ycombinator.com/companies/acme", "localhost", "http://192.168.1.4", "", "not a url", null, undefined]) {
    assert.equal(normalizeDomain(raw), null, String(raw));
  }
});

test("a company is accepted once: duplicates in the batch and domains already in the database are dropped", () => {
  const leads = [
    { companyName: "Acme", websiteUrl: "https://www.acme.com" },
    { companyName: "Acme (again)", websiteUrl: "acme.com/careers" },
    { companyName: "Known", websiteUrl: "https://known.io" },
    { companyName: "Board link", websiteUrl: "https://boards.greenhouse.io/x" },
    { companyName: "Fresh", websiteUrl: "fresh.dev" },
  ];
  const out = dedupeLeads(leads, ["known.io"]);
  assert.deepEqual(out.fresh.map((l) => [l.companyName, l.domain]), [["Acme", "acme.com"], ["Fresh", "fresh.dev"]]);
  assert.deepEqual(out.duplicates, ["acme.com", "known.io"]);
  assert.deepEqual(out.invalid, ["https://boards.greenhouse.io/x"]);
  // Running the same batch again accepts nothing.
  assert.equal(dedupeLeads(leads, ["known.io", ...out.fresh.map((l) => l.domain)]).fresh.length, 0);
});

test("a reply is matched by the sender's company domain, never by a personal mailbox", () => {
  assert.equal(emailAddress("Sam Lee <Sam@Acme.com>"), "sam@acme.com");
  assert.equal(emailDomain("Sam Lee <sam@mail.acme.com>"), "mail.acme.com");
  assert.equal(emailDomain("sam@gmail.com"), null);
  assert.equal(emailDomain("nonsense"), null);
});

// ---------- US / UK / EU timezone scheduling ----------

test("each region maps to its timezone, and an unknown timezone name falls back to the region", () => {
  assert.deepEqual(REGION_KEYS.map((r) => REGION_TIMEZONE[r]), ["America/New_York", "Europe/London", "Europe/Berlin", "America/New_York"]);
  assert.equal(timezoneFor("EU", "Europe/Paris"), "Europe/Paris");
  assert.equal(timezoneFor("UK", "Mars/Olympus"), "Europe/London");
  assert.equal(timezoneFor("US", null), "America/New_York");
  assert.equal(detectRegion("London, UK (Remote)"), "UK");
  assert.equal(detectRegion("Berlin or remote in Europe"), "EU");
  assert.equal(detectRegion("San Francisco, CA"), "US");
  assert.equal(detectRegion("Remote, US"), "US");
  assert.equal(detectRegion("Join us, fully remote"), "GLOBAL");
});

test("wall-clock times convert correctly in winter and in summer", () => {
  assert.equal(zonedToUtc(2027, 1, 12, 9 * 60, "America/New_York").toISOString(), "2027-01-12T14:00:00.000Z");
  assert.equal(zonedToUtc(2027, 7, 13, 9 * 60, "America/New_York").toISOString(), "2027-07-13T13:00:00.000Z");
  assert.equal(zonedToUtc(2027, 1, 12, 9 * 60, "Europe/London").toISOString(), "2027-01-12T09:00:00.000Z");
  assert.equal(zonedToUtc(2027, 7, 13, 9 * 60, "Europe/London").toISOString(), "2027-07-13T08:00:00.000Z");
  assert.equal(zonedToUtc(2027, 1, 12, 9 * 60, "Europe/Berlin").toISOString(), "2027-01-12T08:00:00.000Z");
  assert.equal(zonedToUtc(2027, 7, 13, 9 * 60, "Europe/Berlin").toISOString(), "2027-07-13T07:00:00.000Z");
});

test("the next send slot is always a weekday between 9:00 and 11:30 local", () => {
  // Tuesday 12 Jan 2027, 7:30 AM IST (02:00 UTC): before every region's morning.
  const morningIst = new Date("2027-01-12T02:00:00Z");
  assert.equal(nextSendSlot(morningIst, "Europe/Berlin").toISOString(), "2027-01-12T08:00:00.000Z");
  assert.equal(nextSendSlot(morningIst, "Europe/London").toISOString(), "2027-01-12T09:00:00.000Z");
  assert.equal(nextSendSlot(morningIst, "America/New_York").toISOString(), "2027-01-12T14:00:00.000Z");
  // Inside the window: now.
  assert.equal(nextSendSlot(new Date("2027-01-12T15:10:00Z"), "America/New_York").toISOString(), "2027-01-12T15:10:00.000Z");
  // 11:30 local is already too late: tomorrow at nine.
  assert.equal(nextSendSlot(new Date("2027-01-12T16:30:00Z"), "America/New_York").toISOString(), "2027-01-13T14:00:00.000Z");
  // Friday afternoon and the weekend roll to Monday.
  assert.equal(nextSendSlot(new Date("2027-01-15T18:00:00Z"), "Europe/London").toISOString(), "2027-01-18T09:00:00.000Z");
  assert.equal(nextSendSlot(new Date("2027-01-16T10:00:00Z"), "Europe/Berlin").toISOString(), "2027-01-18T08:00:00.000Z");
});

test("the sender only releases email during the local morning, with a short grace period", () => {
  const ny = (time: string) => isInSendWindow(new Date(`2027-01-12T${time}:00Z`), "America/New_York");
  assert.equal(ny("13:59"), false);
  assert.equal(ny("14:00"), true);
  assert.equal(ny("16:29"), true);
  assert.equal(ny("16:45"), true);
  assert.equal(ny("16:50"), false);
  assert.equal(isInSendWindow(new Date("2027-01-16T15:00:00Z"), "America/New_York"), false, "Saturday");
});

test("a batch of 20 is spread 3 to 8 minutes apart inside each company's own morning", () => {
  const zones = ["America/New_York", "Europe/London", "Europe/Berlin"];
  const items = Array.from({ length: DAILY_TARGET }, (_, i) => ({ id: `c${i}`, timezone: zones[i % 3]! }));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const times = scheduleBatch(items, new Date("2027-01-12T02:00:00Z"), random);
  assert.equal(times.size, DAILY_TARGET);
  for (const zone of zones) {
    const mine = items.filter((i) => i.timezone === zone).map((i) => times.get(i.id)!.getTime());
    for (const t of mine) {
      const local = localTime(new Date(t), zone);
      assert.ok(local.weekday >= 1 && local.weekday <= 5, `${zone}: weekday`);
      assert.ok(local.minutes >= 9 * 60 && local.minutes < 11 * 60 + 30, `${zone}: ${local.minutes} minutes is outside 9:00-11:30`);
      assert.equal(local.day, 12, `${zone}: same day`);
    }
    for (let i = 1; i < mine.length; i++) {
      const gap = (mine[i]! - mine[i - 1]!) / MINUTE;
      assert.ok(gap >= 3 && gap <= 8, `${zone}: gap of ${gap} minutes`);
    }
  }
});

test("a full morning spills into the next business day, and new approvals queue behind earlier ones", () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, timezone: "Europe/London" }));
  const times = [...scheduleBatch(items, new Date("2027-01-15T02:00:00Z"), () => 0.5).values()];
  const days = new Set(times.map((t) => localTime(t, "Europe/London").day));
  assert.deepEqual([...days], [15, 18], "Friday, then Monday");
  for (const t of times) assert.ok(isInSendWindow(t, "Europe/London"));

  const busy = new Date("2027-01-12T10:00:00Z");
  const next = scheduleBatch([{ id: "late", timezone: "Europe/London" }], new Date("2027-01-12T02:00:00Z"), () => 0, { "Europe/London": busy }).get("late")!;
  assert.equal((next.getTime() - busy.getTime()) / MINUTE, 3);
});

test("follow-ups land 3 and 7 days later, in the local morning, never on a weekend", () => {
  const sent = new Date("2027-01-13T14:20:00Z"); // Wednesday 9:20 in New York
  const day3 = followUpSlot(sent, 3, "America/New_York", () => 0.5);
  const day7 = followUpSlot(sent, 7, "America/New_York", () => 0.5);
  // Day 3 is a Saturday, so it moves to Monday the 18th.
  assert.deepEqual([localTime(day3, "America/New_York").day, localTime(day3, "America/New_York").weekday], [18, 1]);
  assert.deepEqual([localTime(day7, "America/New_York").day, localTime(day7, "America/New_York").weekday], [20, 3]);
  for (const t of [day3, day7]) assert.ok(isInSendWindow(t, "America/New_York"));
});

// ---------- Auto-cancelling follow-ups on reply ----------

const messages = (statuses: string[]) => statuses.map((status, i) => ({ id: `m${i + 1}`, stepNumber: i + 1, status: status as "draft" }));

test("a reply cancels every email that has not gone out and sets progress to 85", () => {
  const plan = planReply(messages(["sent", "scheduled", "approved"]));
  assert.deepEqual(plan.company, { status: "replied", progressPercent: 85 });
  assert.deepEqual(plan.cancel, ["m2", "m3"]);
  // Sent, failed and cancelled messages are history and stay untouched.
  assert.deepEqual(planReply(messages(["sent", "sent", "failed"])).cancel, []);
  assert.deepEqual(planReply(messages(["scheduled", "approved", "draft"])).cancel, ["m1", "m2", "m3"]);
});

test("the first email schedules both follow-ups; later steps only advance the status", () => {
  const sentAt = new Date("2027-01-12T14:20:00Z");
  const first = planSent({ stepNumber: 1, companyStatus: "approved", timezone: "America/New_York", sentAt, messages: messages(["scheduled", "approved", "approved"]) }, () => 0);
  assert.deepEqual(first.company, { status: "sent_initial", progressPercent: 60, timestamp: "initialSentAt" });
  assert.deepEqual(first.schedule.map((s) => s.id), ["m2", "m3"]);
  assert.equal(first.schedule[0]!.scheduledSendAt.toISOString(), "2027-01-15T14:20:00.000Z");
  assert.equal(first.schedule[1]!.scheduledSendAt.toISOString(), "2027-01-19T14:20:00.000Z");

  const second = planSent({ stepNumber: 2, companyStatus: "sent_initial", timezone: "America/New_York", sentAt, messages: messages(["sent", "scheduled", "scheduled"]) });
  assert.deepEqual(second, { company: { status: "followup_1_sent", progressPercent: 70, timestamp: "followup1SentAt" }, schedule: [] });
  const third = planSent({ stepNumber: 3, companyStatus: "followup_1_sent", timezone: "America/New_York", sentAt, messages: [] });
  assert.deepEqual(third.company, { status: "followup_2_sent", progressPercent: 80, timestamp: "followup2SentAt" });
});

test("an email reported late never reopens a company that replied, and schedules nothing", () => {
  for (const status of ["replied", "interview_booked", "completed_closed", "skipped"] as const) {
    const plan = planSent({ stepNumber: 1, companyStatus: status, timezone: "Europe/London", sentAt: new Date(), messages: messages(["scheduled", "approved", "approved"]) });
    assert.deepEqual(plan, { company: null, schedule: [] }, status);
  }
  // A duplicate report for step 1 does not move a company back from follow-up 1.
  assert.equal(planSent({ stepNumber: 1, companyStatus: "followup_1_sent", timezone: "Europe/London", sentAt: new Date(), messages: [] }).company, null);
});

// ---------- 0-100% progress tracking ----------

test("progress runs from 0 to 100 and only ever rises along the pipeline", () => {
  const pipeline = COMPANY_STATUS_KEYS.filter((s) => s !== "skipped");
  const values = pipeline.map(progressFor);
  assert.deepEqual(values, [10, 25, 40, 50, 60, 70, 80, 85, 95, 100]);
  for (let i = 1; i < values.length; i++) assert.ok(values[i]! > values[i - 1]!, pipeline[i]);
  assert.equal(progressFor("replied"), 85);
  assert.equal(progressFor("skipped"), 0);
  for (const value of Object.values(STATUS_PROGRESS)) assert.ok(Number.isInteger(value) && value >= 0 && value <= 100);
  assert.equal(Object.keys(STATUS_PROGRESS).length, COMPANY_STATUS_KEYS.length);
});

test("a day is completed only when all four daily targets are met", () => {
  const day = { companiesCollected: 20, emailsEnriched: 20, emailsApproved: 20, emailsSent: 20, followupsSent: 4, linkedinCompleted: 20, repliesReceived: 1, sendFailures: 0 };
  assert.equal(runStatusFor(day), "completed");
  assert.equal(runStatusFor({ ...day, linkedinCompleted: 19 }), "running");
  assert.equal(runStatusFor({ ...day, emailsSent: 18, sendFailures: 2 }), "partial_error");
  assert.equal(runStatusFor({ ...day, sendFailures: 1 }), "completed");
});

// ---------- Human-sounding copy ----------

const base: CopyInput = { companyName: "Acme", domain: "acme.com", targetTrack: "startup_fulltime", region: "US", roleTitle: "Forward Deployed Engineer - Remote (US/EU)", daysOpen: 5, siteAuditInsight: "acme.com has no DMARC record, so anyone can send email that looks like yours.", contactName: "Sam Lee" };
const variants: CopyInput[] = [
  base,
  ...TRACK_KEYS.flatMap((targetTrack) => REGION_KEYS.map((region) => ({ ...base, targetTrack, region }))),
  { ...base, siteAuditInsight: null },
  { ...base, contactName: "" },
  { ...base, daysOpen: 45 },
  { ...base, roleTitle: "" },
  { ...base, companyName: "The Very Long Named International Automation Company GmbH", roleTitle: "Senior Staff Forward Deployed AI Automation Solutions Engineer", region: "GLOBAL", daysOpen: 90 },
  { ...base, siteAuditInsight: "a finding that rambles on ".repeat(12) },
];

test("every template email is under 75 words, plain, and free of AI clichés", () => {
  for (const input of variants) {
    const set = templateDrafts(input);
    const label = `${input.targetTrack}/${input.region}/${input.companyName}`;
    assert.deepEqual(draftSetProblems(set), [], label);
    for (const email of set.emails) {
      assert.ok(wordCount(email.emailBody) < EMAIL_WORD_LIMIT, `${label} step ${email.stepNumber}: ${wordCount(email.emailBody)} words`);
      assert.equal(soundsStiff(email.emailBody), false, label);
      assert.deepEqual(longSentences(email.emailBody, 22), [], label);
      assert.equal(email.subjectLine, email.subjectLine.toLowerCase(), "subjects are lower case");
      assert.doesNotMatch(email.emailBody, /!|\bundefined\b|\bnull\b| {2}/, label);
    }
    assert.ok(set.linkedinConnectionNote.length <= LINKEDIN_NOTE_LIMIT, `${label}: note is ${set.linkedinConnectionNote.length} characters`);
    assert.doesNotMatch(set.linkedinConnectionNote, /trial|retainer|invoice|\bundefined\b/i, "the LinkedIn note carries no sales pitch");
  }
});

test("the first email names the finding, the overlap hours, the billing line and a trial", () => {
  const body = templateDrafts(base).emails[0].emailBody;
  assert.match(body, /^Hi Sam, saw the Forward Deployed Engineer role at Acme\./);
  assert.match(body, /Quick tip: acme\.com has no DMARC record/);
  assert.match(body, /online 9 AM–1 PM EST, with easy USD invoicing via Wise or Deel/);
  assert.match(body, /10-min chat, or a paid 1-week trial\?$/);
  assert.match(frictionLine("UK"), /2 PM–6 PM GMT.*GBP/);
  assert.match(frictionLine("EU"), /3 PM–7 PM CET.*EUR/);
});

test("the pitch changes with the track: retainer for stale roles, white-label for agencies", () => {
  assert.equal(wantsRetainer({ targetTrack: "startup_fulltime", daysOpen: 29 }), false);
  assert.equal(wantsRetainer({ targetTrack: "startup_fulltime", daysOpen: 30 }), true);
  assert.equal(wantsRetainer({ targetTrack: "startup_retainer", daysOpen: null }), true);
  assert.equal(wantsRetainer({ targetTrack: "agency_whitelabel", daysOpen: 90 }), false);
  assert.match(templateDrafts({ ...base, daysOpen: 45 }).emails[0].emailBody, /is still open\..*part-time, 15–20 hrs a week/);
  const agency = templateDrafts({ ...base, targetTrack: "agency_whitelabel" });
  assert.match(agency.emails[0].emailBody, /white-label dev and AI automation work\. You take on more client projects without a full-time hire\./);
  assert.doesNotMatch(agency.emails[0].emailBody, /role at Acme/);
  assert.match(agency.emails[2].emailBody, /white-label/);
  for (const set of [agency, templateDrafts(base)]) assert.match(set.emails[2].emailBody, /monthly retainer.*paid 1-week trial/is);
});

test("a pitch never invents a finding or a number about the sender", () => {
  const none = templateDrafts({ ...base, siteAuditInsight: null });
  assert.doesNotMatch(none.emails.map((e) => e.emailBody).join(" "), /Quick tip|fixes for acme\.com/);
  assert.doesNotMatch(none.linkedinConnectionNote, /noticed|tip/i);
  // The honest-pitch rule: no customers, revenue, traffic or volume claims in any proof line.
  for (const line of Object.values(PROOF)) assert.doesNotMatch(line, /customers?|clients?|revenue|\$|users|high[- ]volume|million|%|\bk\b/i, line);
});

test("drafts that break the rules are caught before they reach the queue", () => {
  const long = Array.from({ length: 80 }, () => "word").join(" ");
  assert.match(emailProblems("hi", long)[0]!, /80 words\. Keep it under 75/);
  assert.match(emailProblems("hi", "I hope this finds you well. Want a paid trial?")[0]!, /stock phrase/);
  assert.match(emailProblems("hi", "We leverage AI to delve into your data. Paid trial?")[0]!, /"leverage", "delve"/);
  assert.match(emailProblems("hi", "I'm thrilled to apply for this role. Paid trial?")[0]!, /stock phrase/);
  assert.match(emailProblems("hi", "Hi [First Name], quick tip for you. Paid trial?")[0]!, /placeholder/);
  assert.match(emailProblems("hi", "Hi Sam, <b>quick</b> tip. Paid trial?")[0]!, /Plain text/);
  assert.deepEqual(emailProblems("quick tip", "Hi Sam, saw the role. Open to a paid 1-week trial?"), []);
  const set = templateDrafts(base);
  assert.match(draftSetProblems({ ...set, emails: [{ ...set.emails[0], emailBody: "Hi Sam, saw the role at Acme. Want to chat?" }, set.emails[1], set.emails[2]] })[0]!, /part-time work or a paid 1-week trial/);
  assert.equal(casualSubject("  Quick Tip For Acme.com!  "), "quick tip for acme.com");
  for (const phrase of ["Grade 6", "delve", "leverage", "thrilled to apply", "I hope this finds you well", "fewer than 75 words", "texting a helpful tip to a founder"]) assert.ok(COPY_RULES.includes(phrase), phrase);
});

// ---------- Mini site audit ----------

const facts = (over: Partial<AuditFacts>): AuditFacts => ({ dmarc: "enforced", spf: "present", page: { hasDescription: true, hasViewport: true, noindex: false, ms: 400 }, ...over });

test("the audit reports the most useful real finding, and nothing when the site is fine", () => {
  assert.equal(pickInsight("acme.com", facts({})), null);
  assert.match(pickInsight("acme.com", facts({ dmarc: "missing", spf: "missing" }))!, /no DMARC record/);
  assert.match(pickInsight("acme.com", facts({ spf: "missing" }))!, /no SPF record/);
  assert.match(pickInsight("acme.com", facts({ dmarc: "none" }))!, /policy is "none"/);
  assert.match(pickInsight("acme.com", facts({ page: { hasDescription: false, hasViewport: true, noindex: false, ms: 400 } }))!, /no meta description/);
  assert.match(pickInsight("acme.com", facts({ page: { hasDescription: true, hasViewport: true, noindex: false, ms: 4200 } }))!, /about 4 seconds/);
  assert.match(pickInsight("acme.com", facts({ dmarc: "missing", page: { hasDescription: true, hasViewport: true, noindex: true, ms: 400 } }))!, /noindex/);
  // A check that could not be made is never reported as a problem.
  assert.equal(pickInsight("acme.com", { dmarc: "unknown", spf: "unknown", page: null }), null);
  for (const insight of [pickInsight("acme.com", facts({ dmarc: "missing" }))!, pickInsight("acme.com", facts({ dmarc: "none" }))!]) assert.ok(wordCount(insight) <= 18, insight);
});

test("DNS answers become facts, and lookups that fail stay unknown", async () => {
  const dnsError = (code: string) => Object.assign(new Error(code), { code });
  const dns = (records: Record<string, string[] | string>, mx = true) => ({
    txt: async (name: string) => {
      const value = records[name];
      if (typeof value === "string" || value === undefined) throw dnsError(value ?? "ENOTFOUND");
      return value;
    },
    hasMx: async () => mx,
  });
  const noPage = async () => null;
  assert.deepEqual(await gatherFacts("acme.com", { dns: dns({ "acme.com": ["v=spf1 include:_spf.google.com ~all"], "_dmarc.acme.com": ["v=DMARC1; p=reject; rua=mailto:d@acme.com"] }), fetchHtml: noPage }), { dmarc: "enforced", spf: "present", page: null });
  assert.deepEqual(await gatherFacts("acme.com", { dns: dns({ "acme.com": ["google-site-verification=abc"], "_dmarc.acme.com": ["v=DMARC1; p=none"] }), fetchHtml: noPage }), { dmarc: "none", spf: "missing", page: null });
  assert.deepEqual(await gatherFacts("acme.com", { dns: dns({ "acme.com": "ENODATA" }), fetchHtml: noPage }), { dmarc: "missing", spf: "missing", page: null });
  // A timeout, a domain that does not exist, and a domain with no mail server prove nothing.
  assert.deepEqual(await gatherFacts("acme.com", { dns: dns({ "acme.com": "ETIMEOUT", "_dmarc.acme.com": "ETIMEOUT" }), fetchHtml: noPage }), { dmarc: "unknown", spf: "unknown", page: null });
  assert.deepEqual(await gatherFacts("gone.example", { dns: dns({}, false), fetchHtml: noPage }), { dmarc: "unknown", spf: "unknown", page: null });
  assert.deepEqual(await gatherFacts("acme.com", { dns: dns({ "acme.com": ["x"] }, false), fetchHtml: noPage }), { dmarc: "unknown", spf: "unknown", page: null });

  const page = readPage(`<html><head><title>Acme</title><meta name="robots" content="noindex, nofollow"><meta name="viewport" content="width=device-width"></head></html>`, 120);
  assert.deepEqual(page, { hasDescription: false, hasViewport: true, noindex: true, ms: 120 });
});
