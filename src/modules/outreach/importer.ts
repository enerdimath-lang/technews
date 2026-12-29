import type { AuditFacts } from "@/modules/outreach/audit";
import type { EmailVerificationKey, SourceKey } from "@/modules/outreach/constants";
import { emailAddress, normalizeDomain, normalizeLinkedinUrl } from "@/modules/outreach/domain";

/**
 * Turns rows from somewhere else into companies for the pipeline: a CSV exported from Apollo,
 * Wellfound or YC, and the companies saved in the older Career OS app. Both follow the same rule
 * as the scraper: an address marked as guessed is never imported. The person and their LinkedIn
 * link are kept; only the address is left out. No database or network access happens here.
 */
export type ImportContact = {
  fullName: string;
  role: string;
  workEmail: string | null;
  emailVerificationStatus: EmailVerificationKey;
  linkedinUrl: string | null;
  /** Set when a connection request was already sent from the old app, so it is not sent twice. */
  linkedinConnectedAt?: Date;
};

export type ImportLead = {
  companyName: string;
  websiteUrl: string;
  source: SourceKey;
  jobUrl?: string | null;
  /** A country or city, read for the region only. */
  location?: string;
  companySize?: string | null;
  description?: string | null;
  roleTitle?: string;
  /** A finding that was already made. Leave undefined to let the site check run. */
  siteAuditInsight?: string | null;
  discoveredAt?: Date;
  notes?: string;
  contact?: ImportContact;
};

/** "17" employees becomes the size label used everywhere else. Null when the text holds no number. */
export function sizeBucket(raw: string | number | null | undefined): string | null {
  const text = String(raw ?? "").replace(/,/g, "");
  if (/^\s*(1-10|11-50|51-200|201\+)\s*$/.test(text)) return text.trim();
  // "11-50 employees" is judged by its upper number, "201+" by its only one.
  const numbers = (text.match(/\d+/g) ?? []).map(Number);
  const n = numbers.length ? Math.max(...numbers) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return n <= 10 ? "1-10" : n <= 50 ? "11-50" : n <= 200 ? "51-200" : "201+";
}
export const SIZE_LABELS = ["1-10", "11-50", "51-200", "201+"] as const;

// ---------- CSV ----------

/** Rows and cells of a CSV file. Quoted cells may hold commas, line breaks and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

/** The column names each export uses for the same thing, in lower case without punctuation. The first one found wins. */
const COLUMNS = {
  companyName: ["company name", "companyname", "company", "organization name", "organization", "account name", "startup", "startup name", "company name for emails"],
  websiteUrl: ["website url", "websiteurl", "website", "company website", "company url", "domain", "company domain", "url", "homepage"],
  fullName: ["full name", "fullname", "contact name", "name", "founder", "founder name", "person"],
  firstName: ["first name", "firstname"],
  lastName: ["last name", "lastname"],
  role: ["role", "title", "job title", "position", "headline"],
  workEmail: ["work email", "workemail", "email", "email address", "contact email", "primary email"],
  linkedinUrl: ["linkedin url", "linkedinurl", "person linkedin url", "linkedin", "linkedin profile", "contact linkedin url", "founder linkedin"],
  emailStatus: ["email status", "email source", "email confidence", "email type", "email verification", "status of email"],
  location: ["country", "company country", "location", "company location", "hq", "headquarters", "city"],
  size: ["company size", "employees", "# employees", "number of employees", "team size", "headcount", "size"],
  description: ["description", "company description", "one liner", "short description", "about", "tagline", "keywords"],
  roleTitle: ["open role", "job", "job opening", "role title", "roletitle", "hiring for"],
  jobUrl: ["job url", "joburl", "listing url", "company profile url", "yc url", "wellfound url", "profile url"],
} as const;
type Field = keyof typeof COLUMNS;

const headerKey = (header: string) => header.toLowerCase().replace(/[_\-.]+/g, " ").replace(/[^a-z0-9# ]/g, "").replace(/\s+/g, " ").trim();

/** Which column of the file holds which field. A file's "Name" is the person unless there is no company column at all. */
export function mapColumns(headers: string[]): Partial<Record<Field, number>> {
  const keys = headers.map(headerKey);
  const map: Partial<Record<Field, number>> = {};
  for (const field of Object.keys(COLUMNS) as Field[]) {
    const index = (COLUMNS[field] as readonly string[]).map((name) => keys.indexOf(name)).find((i) => i >= 0);
    if (index !== undefined) map[field] = index;
  }
  // A YC export has "Name" for the company and nothing for a person.
  if (map.companyName === undefined && map.fullName !== undefined && keys[map.fullName] === "name") {
    map.companyName = map.fullName;
    delete map.fullName;
  }
  return map;
}

/** Words an export uses for an address it made up from a pattern rather than found. */
const GUESSED = /guess|extrapolat|pattern|predict|inferred|catch[- ]?all|accept[- ]?all|unavailable|unverif|risky|unknown|invalid|bounced?/i;
const CONFIRMED = /^(verified|valid|confirmed|deliverable|safe)$/i;

export type CsvImport = {
  leads: ImportLead[];
  /** Rows that could not be used, with the reason, numbered as in the file (the header is line 1). */
  skipped: { line: number; reason: string }[];
  /** Addresses left out because the file marks them as guessed or unconfirmed. The row itself is kept. */
  guessedEmailsDropped: number;
  /** The file's column for each field, for showing the user what was understood. */
  columns: Partial<Record<Field, string>>;
};

/**
 * Reads an exported CSV. One company per domain: when a file lists several people at one company,
 * the first row with a usable contact wins. `source` says where the file came from.
 */
export function csvToLeads(text: string, source: SourceKey = "manual", maxRows = 500): CsvImport {
  const rows = parseCsv(text);
  const out: CsvImport = { leads: [], skipped: [], guessedEmailsDropped: 0, columns: {} };
  if (rows.length < 2) {
    out.skipped.push({ line: 1, reason: "The file needs a header line and at least one row." });
    return out;
  }
  const headers = rows[0]!;
  const map = mapColumns(headers);
  for (const [field, index] of Object.entries(map)) out.columns[field as Field] = headers[index]!.trim();
  if (map.companyName === undefined || map.websiteUrl === undefined) {
    out.skipped.push({ line: 1, reason: `The file needs a company name column and a website column. Found: ${headers.map((h) => h.trim()).filter(Boolean).join(", ") || "no headers"}.` });
    return out;
  }
  const byDomain = new Map<string, ImportLead>();
  for (const [i, row] of rows.slice(1, maxRows + 1).entries()) {
    const line = i + 2;
    const cell = (field: Field) => (map[field] === undefined ? "" : (row[map[field]!] ?? "").replace(/\s+/g, " ").trim());
    const companyName = cell("companyName");
    const domain = normalizeDomain(cell("websiteUrl"));
    if (!companyName) { out.skipped.push({ line, reason: "No company name." }); continue; }
    if (!domain) { out.skipped.push({ line, reason: `"${cell("websiteUrl") || "(empty)"}" is not a company website.` }); continue; }

    const status = cell("emailStatus");
    let workEmail = emailAddress(cell("workEmail"));
    if (workEmail && !/^[^@\s]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(workEmail)) workEmail = null;
    if (workEmail && status && GUESSED.test(status)) {
      workEmail = null;
      out.guessedEmailsDropped++;
    }
    const fullName = cell("fullName") || [cell("firstName"), cell("lastName")].filter(Boolean).join(" ");
    const linkedinUrl = normalizeLinkedinUrl(cell("linkedinUrl"));
    const contact: ImportContact | undefined = workEmail || linkedinUrl
      ? { fullName, role: cell("role"), workEmail, emailVerificationStatus: workEmail && CONFIRMED.test(status) ? "verified" : "unverified", linkedinUrl }
      : undefined;
    const lead: ImportLead = {
      companyName, websiteUrl: domain, source, location: cell("location"), companySize: sizeBucket(cell("size")), description: cell("description") || null,
      roleTitle: cell("roleTitle"), jobUrl: cell("jobUrl") || null, notes: "Imported from a CSV file.", contact,
    };
    const earlier = byDomain.get(domain);
    if (!earlier) byDomain.set(domain, lead);
    else if (!earlier.contact && contact) byDomain.set(domain, { ...earlier, contact });
    else out.skipped.push({ line, reason: `${domain} is already in this file; one contact per company is kept.` });
  }
  if (rows.length - 1 > maxRows) out.skipped.push({ line: maxRows + 2, reason: `Only the first ${maxRows} rows were read. Import the rest as a second file.` });
  out.leads = [...byDomain.values()];
  return out;
}

// ---------- Career OS (the older app on port 3100) ----------

export type CareerOsCompany = {
  name: string; domain: string; source: string; source_url: string | null; status: string; country: string | null; headcount_range: string | null;
  industry_niche: string | null; website_summary: string | null; has_mx: boolean | null; has_spf: boolean | null; dmarc_policy: string | null; created_at: Date;
};
export type CareerOsContact = {
  full_name: string | null; handle: string | null; profile_url: string | null; role_title: string | null; email: string | null; email_source: string | null;
  linkedin_url: string | null; outreach_stage: string; do_not_contact: boolean; li_connect_sent_at?: Date | null;
};

const CAREER_OS_SOURCE: Record<string, SourceKey> = { YC_Directory: "yc_workatastartup", YC_CSV: "yc_workatastartup", Wellfound_CSV: "wellfound", ProductHunt_RSS: "producthunt" };

/** The DNS facts Career OS stored, in the shape the site check uses. A lookup that failed there stays unknown here. */
export function careerOsAuditFacts(company: Pick<CareerOsCompany, "has_mx" | "has_spf" | "dmarc_policy">): AuditFacts {
  if (company.has_mx !== true) return { dmarc: "unknown", spf: "unknown", page: null };
  return {
    dmarc: company.dmarc_policy === "missing" ? "missing" : company.dmarc_policy === "none" ? "none" : company.dmarc_policy ? "enforced" : "unknown",
    spf: company.has_spf === false ? "missing" : company.has_spf === true ? "present" : "unknown",
    page: null,
  };
}

/**
 * One Career OS company with its contacts, as a lead for this app.
 * - A guessed address is never carried over. The person's name and LinkedIn link are.
 * - A real address (read from the website, imported or typed by hand) is offered to `pickEmail`, which applies the app's own priority rules.
 * - People asked never to be contacted are left out entirely. An archived company is not imported (null).
 */
export function careerOsToLead(
  company: CareerOsCompany, contacts: CareerOsContact[],
  pickEmail: (emails: string[], founderName?: string) => string | null, insight: (domain: string, facts: AuditFacts) => string | null,
): { lead: ImportLead; guessedEmailsDropped: number } | null {
  if (company.status === "ARCHIVED") return null;
  const usable = contacts.filter((c) => !c.do_not_contact);
  const guessed = usable.filter((c) => c.email && (c.email_source === "guessed" || !c.email_source));
  const realEmails = [...new Set(usable.filter((c) => c.email && c.email_source && c.email_source !== "guessed").map((c) => c.email!.trim().toLowerCase()))];
  const people = usable.filter((c) => c.full_name?.trim());
  const person = people.find((c) => c.outreach_stage === "LI_CONNECT_SENT") ?? people.find((c) => normalizeLinkedinUrl(c.linkedin_url)) ?? people[0];
  const linkedinUrl = normalizeLinkedinUrl(person?.linkedin_url);
  const workEmail = pickEmail(realEmails, person?.full_name ?? undefined);
  const handles = usable.filter((c) => !c.full_name && c.profile_url && /^https?:\/\//.test(c.profile_url)).slice(0, 3);
  const notes = [
    `Imported from Career OS (${company.source.replace(/_/g, " ")}).`,
    realEmails.filter((e) => e !== workEmail).length > 0 && `Other addresses on the website: ${realEmails.filter((e) => e !== workEmail).slice(0, 6).join(", ")}`,
    guessed.length > 0 && `${guessed.length} guessed ${guessed.length === 1 ? "address was" : "addresses were"} left behind.`,
    ...handles.map((c) => `${c.role_title || "Profile"}: ${c.profile_url}`),
  ].filter((line): line is string => Boolean(line)).join("\n");

  return {
    guessedEmailsDropped: guessed.length,
    lead: {
      companyName: company.name, websiteUrl: company.domain, source: CAREER_OS_SOURCE[company.source] ?? "manual",
      jobUrl: /^https?:\/\//.test(company.source_url ?? "") ? company.source_url : null, location: company.country ?? "",
      companySize: sizeBucket(company.headcount_range), description: [company.website_summary, company.industry_niche].filter(Boolean).join("\n") || null,
      siteAuditInsight: insight(company.domain, careerOsAuditFacts(company)), discoveredAt: company.created_at, notes,
      contact: workEmail || linkedinUrl ? {
        fullName: person?.full_name?.trim() ?? "", role: person?.role_title?.trim() ?? "", workEmail, emailVerificationStatus: workEmail ? "verified" : "unverified", linkedinUrl,
        ...(person?.outreach_stage === "LI_CONNECT_SENT" ? { linkedinConnectedAt: person.li_connect_sent_at ?? company.created_at } : {}),
      } : undefined,
    },
  };
}
