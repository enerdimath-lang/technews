/**
 * One-time move of the companies saved in Career OS (the older outreach app, services/job-finder,
 * port 3100) into this app's database.
 *
 *   npm run import:career-os            shows what would be imported and changes nothing
 *   npm run import:career-os -- --apply imports
 *
 * Safe to run again: a company whose domain is already here is skipped. Guessed email addresses
 * are never carried over; the person's name and LinkedIn link are. Career OS itself is only read.
 *
 * It reads the Career OS database from CAREER_OS_DATABASE_URL, or from DATABASE_URL in
 * services/job-finder/.env. This app's own database comes from the usual .env.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { pickInsight } from "@/modules/outreach/audit";
import { normalizeDomain } from "@/modules/outreach/domain";
import { pickSiteEmail } from "@/modules/outreach/enrich";
import { careerOsToLead, type CareerOsCompany, type CareerOsContact, type ImportLead } from "@/modules/outreach/importer";
import { importCompanies } from "@/modules/outreach/service";
import { db } from "@/modules/shared/db";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apply = process.argv.includes("--apply");

function careerOsUrl() {
  if (process.env.CAREER_OS_DATABASE_URL) return process.env.CAREER_OS_DATABASE_URL;
  try {
    const line = readFileSync(path.join(root, "services/job-finder/.env"), "utf8").split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=/.test(l));
    return line?.replace(/^\s*DATABASE_URL\s*=\s*/, "").trim().replace(/^(['"])(.*)\1$/, "$2");
  } catch {
    return undefined;
  }
}

const url = careerOsUrl();
if (!url) {
  console.error("Could not find the Career OS database. Set CAREER_OS_DATABASE_URL, or DATABASE_URL in services/job-finder/.env.");
  process.exit(1);
}

const old = new pg.Client({ connectionString: url });
await old.connect();
let companies: (CareerOsCompany & { id: string })[];
let contacts: (CareerOsContact & { company_id: string })[];
try {
  companies = (await old.query(`SELECT id, name, domain, source, source_url, status, country, headcount_range, industry_niche, website_summary, has_mx, has_spf, dmarc_policy, created_at FROM companies ORDER BY created_at`)).rows;
  // The day a LinkedIn request went out comes from the log, so it is recorded on the right day here.
  contacts = (await old.query(`
    SELECT c.company_id, c.full_name, c.handle, c.profile_url, c.role_title, c.email, c.email_source, c.linkedin_url, c.outreach_stage, c.do_not_contact,
           (SELECT min(l.executed_at) FROM outreach_logs l WHERE l.contact_id = c.id AND l.channel = 'LINKEDIN_CONNECT' AND l.delivery_status = 'SENT') AS li_connect_sent_at
    FROM contacts c ORDER BY c.created_at`)).rows;
} finally {
  await old.end();
}

const byCompany = new Map<string, CareerOsContact[]>();
for (const { company_id, ...contact } of contacts) byCompany.set(company_id, [...(byCompany.get(company_id) ?? []), contact]);

const leads: ImportLead[] = [];
let guessedDropped = 0;
let archived = 0;
for (const company of companies) {
  const mapped = careerOsToLead(company, byCompany.get(company.id) ?? [], pickSiteEmail, pickInsight);
  if (!mapped) { archived++; continue; }
  leads.push(mapped.lead);
  guessedDropped += mapped.guessedEmailsDropped;
}

const domains = leads.map((l) => normalizeDomain(l.websiteUrl)).filter((d): d is string => d !== null);
const already = new Set((await db().jobTargetCompany.findMany({ where: { websiteUrl: { in: domains } }, select: { websiteUrl: true } })).map((c) => c.websiteUrl));
const fresh = leads.filter((l) => { const d = normalizeDomain(l.websiteUrl); return d !== null && !already.has(d); });

console.log(`Career OS: ${companies.length} companies, ${contacts.length} contacts.`);
console.log(`Already in this app (skipped): ${leads.length - fresh.length - leads.filter((l) => normalizeDomain(l.websiteUrl) === null).length}`);
console.log(`Not a company website (skipped): ${leads.filter((l) => normalizeDomain(l.websiteUrl) === null).length}${archived ? `, archived (skipped): ${archived}` : ""}`);
console.log(`To import: ${fresh.length}`);
console.log(`  with a real email:        ${fresh.filter((l) => l.contact?.workEmail).length}`);
console.log(`  LinkedIn only:            ${fresh.filter((l) => l.contact && !l.contact.workEmail).length}`);
console.log(`  waiting for a contact:    ${fresh.filter((l) => !l.contact).length}`);
console.log(`  LinkedIn request already sent: ${fresh.filter((l) => l.contact?.linkedinConnectedAt).length}`);
console.log(`Guessed addresses left behind: ${guessedDropped}`);

if (!apply) {
  console.log("\nNothing was changed. Run again with --apply to import.");
} else {
  const result = await importCompanies(leads);
  console.log(`\nImported ${result.created}: ${result.withEmail} with an email, ${result.withContact - result.withEmail} LinkedIn only, ${result.waitingForContact} waiting for a contact.`);
  if (result.failed.length) console.log(`Contacts that could not be saved: ${result.failed.join(", ")}`);
}
await db().$disconnect();
