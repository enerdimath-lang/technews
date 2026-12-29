import assert from "node:assert/strict";
import { test } from "node:test";
import { pickInsight } from "@/modules/outreach/audit";
import { pickSiteEmail } from "@/modules/outreach/enrich";
import { careerOsAuditFacts, careerOsToLead, csvToLeads, mapColumns, parseCsv, sizeBucket, type CareerOsCompany, type CareerOsContact } from "@/modules/outreach/importer";
import { enrichmentSchema } from "@/modules/outreach/service";

// ---------- CSV import ----------

test("a CSV is read with quoted commas, line breaks inside cells, doubled quotes and a byte-order mark", () => {
  assert.deepEqual(parseCsv('\uFEFFa,b,c\r\n"x, y","line one\nline two","say ""hi"""\r\n\r\n1,,3\n'), [["a", "b", "c"], ["x, y", "line one\nline two", 'say "hi"'], ["1", "", "3"]]);
  assert.deepEqual(parseCsv(""), []);
});

test("Apollo, Wellfound and YC column names all map to the same fields", () => {
  assert.deepEqual(mapColumns(["First Name", "Last Name", "Title", "Company", "Email", "Email Status", "Person Linkedin Url", "Website", "# Employees", "Country"]), { firstName: 0, lastName: 1, role: 2, companyName: 3, workEmail: 4, emailStatus: 5, linkedinUrl: 6, websiteUrl: 7, size: 8, location: 9 });
  assert.deepEqual(mapColumns(["companyName", "websiteUrl", "fullName", "role", "workEmail", "linkedinUrl"]), { companyName: 0, websiteUrl: 1, fullName: 2, role: 3, workEmail: 4, linkedinUrl: 5 });
  // A YC export calls the company "Name" and has no person column.
  assert.deepEqual(mapColumns(["Name", "Website", "One Liner", "Team Size"]), { companyName: 0, websiteUrl: 1, description: 2, size: 3 });
  assert.deepEqual(mapColumns(["Startup Name", "Company URL", "Founder Name", "LinkedIn"]), { companyName: 0, websiteUrl: 1, fullName: 2, linkedinUrl: 3 });
});

const APOLLO = `First Name,Last Name,Title,Company,Email,Email Status,Person Linkedin Url,Website,# Employees,Country
Sam,Lee,CTO,Acme,sam@acme.com,Verified,http://www.linkedin.com/in/samlee,https://www.acme.com/about,17,United States
Jo,Park,CEO,"Beta, Inc.",jo@beta.io,Guessed,linkedin.com/in/jopark,beta.io,"1,200",United Kingdom
Kim,Roe,Founder,Gamma,kim@gamma.dev,Extrapolated,,gamma.dev,8,Germany
Al,Fox,Founder,Delta,al@delta.ai,,https://www.linkedin.com/in/alfox,delta.ai,,
Zed,Ng,Engineer,Acme,zed@acme.com,Verified,,acme.com,17,United States
,,,No Site Co,x@nosite.com,Verified,,linkedin.com/company/nosite,5,
Pat,Dee,CEO,,pat@x.com,Verified,,x-co.com,5,
Ann,Poe,CEO,Epsilon,not-an-email,Verified,,epsilon.co,30,France`;

test("a guessed address is left out of an import, and the person and LinkedIn link are kept", () => {
  const out = csvToLeads(APOLLO, "manual");
  assert.deepEqual(out.leads.map((l) => l.websiteUrl), ["acme.com", "beta.io", "gamma.dev", "delta.ai", "epsilon.co"]);
  const [acme, beta, gamma, delta, epsilon] = out.leads;
  assert.deepEqual(acme!.contact, { fullName: "Sam Lee", role: "CTO", workEmail: "sam@acme.com", emailVerificationStatus: "verified", linkedinUrl: "https://www.linkedin.com/in/samlee" });
  assert.equal(acme!.companySize, "11-50");
  assert.equal(acme!.location, "United States");
  // Guessed: the address is gone, the LinkedIn link stays.
  assert.deepEqual(beta!.contact, { fullName: "Jo Park", role: "CEO", workEmail: null, emailVerificationStatus: "unverified", linkedinUrl: "https://linkedin.com/in/jopark" });
  assert.equal(beta!.companyName, "Beta, Inc.");
  assert.equal(beta!.companySize, "201+");
  // Extrapolated with no LinkedIn link: the company comes in with no contact at all.
  assert.equal(gamma!.contact, undefined);
  // No status column value: the address is kept, but not called verified.
  assert.equal(delta!.contact!.workEmail, "al@delta.ai");
  assert.equal(delta!.contact!.emailVerificationStatus, "unverified");
  assert.equal(epsilon!.contact, undefined, "a malformed address is not imported");
  assert.equal(out.guessedEmailsDropped, 2);
  for (const lead of out.leads) assert.ok(!JSON.stringify(lead).includes("jo@beta.io") && !JSON.stringify(lead).includes("kim@gamma.dev"));
  assert.deepEqual(out.skipped.map((s) => s.line), [6, 7, 8]);
  assert.match(out.skipped[0]!.reason, /acme\.com is already in this file/);
  assert.match(out.skipped[1]!.reason, /is not a company website/);
  assert.match(out.skipped[2]!.reason, /No company name/);
  // Every contact that came through is one the app accepts.
  for (const lead of out.leads) if (lead.contact) assert.ok(enrichmentSchema.safeParse({ companyId: "00000000-0000-4000-8000-000000000000", contact: lead.contact }).success, lead.companyName);
});

test("a file without the two needed columns, or with too many rows, says so instead of importing something wrong", () => {
  assert.match(csvToLeads("Email,Title\na@b.com,CEO", "manual").skipped[0]!.reason, /needs a company name column and a website column/);
  assert.match(csvToLeads("Company,Website", "manual").skipped[0]!.reason, /header line and at least one row/);
  const many = csvToLeads(`Company,Website\n${Array.from({ length: 12 }, (_, i) => `Co ${i},co${i}.com`).join("\n")}`, "wellfound", 10);
  assert.equal(many.leads.length, 10);
  assert.equal(many.leads[0]!.source, "wellfound");
  assert.match(many.skipped.at(-1)!.reason, /Only the first 10 rows were read/);
});

test("team sizes become the four size labels", () => {
  assert.deepEqual([3, "10", "11", "17 employees", "11-50", "51-200 employees", "1,200", "201+", "", null, "n/a", 0].map(sizeBucket), ["1-10", "1-10", "11-50", "11-50", "11-50", "51-200", "201+", "201+", null, null, null, null]);
});

// ---------- Career OS ----------

const company = (over: Partial<CareerOsCompany> = {}): CareerOsCompany => ({ name: "Volantio", domain: "volantio.com", source: "YC_Directory", source_url: "https://www.ycombinator.com/companies/volantio", status: "AUDITED", country: "United States", headcount_range: "19", industry_niche: "Airlines", website_summary: "Agentic AI platform for airlines", has_mx: true, has_spf: true, dmarc_policy: "none", created_at: new Date("2026-12-01T05:00:00Z"), ...over });
const contact = (over: Partial<CareerOsContact> = {}): CareerOsContact => ({ full_name: null, handle: null, profile_url: null, role_title: null, email: null, email_source: null, linkedin_url: null, outreach_stage: "NEW", do_not_contact: false, ...over });
const toLead = (c: CareerOsCompany, k: CareerOsContact[]) => careerOsToLead(c, k, pickSiteEmail, pickInsight);

test("a Career OS company keeps its real team address and its founder's LinkedIn link, and loses the guessed address", () => {
  const out = toLead(company(), [
    contact({ full_name: "Fenn Bailey", role_title: "Founder", email: "fenn@volantio.com", email_source: "guessed", linkedin_url: "https://www.linkedin.com/in/fenn" }),
    contact({ email: "Info@Volantio.com", email_source: "website" }),
    contact({ email: "sales@volantio.com", email_source: "website" }),
  ])!;
  assert.deepEqual(out.lead.contact, { fullName: "Fenn Bailey", role: "Founder", workEmail: "info@volantio.com", emailVerificationStatus: "verified", linkedinUrl: "https://www.linkedin.com/in/fenn" });
  assert.equal(out.guessedEmailsDropped, 1);
  assert.ok(!JSON.stringify(out.lead).includes("fenn@volantio.com"), "the guessed address is nowhere in what is imported");
  assert.match(out.lead.notes!, /Imported from Career OS \(YC Directory\)\./);
  assert.match(out.lead.notes!, /Other addresses on the website: sales@volantio\.com/);
  assert.match(out.lead.notes!, /1 guessed address was left behind/);
  assert.equal(out.lead.source, "yc_workatastartup");
  assert.equal(out.lead.jobUrl, "https://www.ycombinator.com/companies/volantio", "the YC page is kept, so founders can still be looked up");
  assert.equal(out.lead.companySize, "11-50");
  assert.equal(out.lead.discoveredAt?.toISOString(), "2026-12-01T05:00:00.000Z", "it is not counted as collected today");
  assert.match(out.lead.siteAuditInsight!, /DMARC policy is p=none: monitoring only/);
});

test("with only a guessed address the founder is kept for LinkedIn; with only a handle the company waits for a contact", () => {
  const linkedinOnly = toLead(company(), [contact({ full_name: "Fenn Bailey", email: "fenn@volantio.com", email_source: "guessed", linkedin_url: "linkedin.com/in/fenn" })])!;
  assert.deepEqual(linkedinOnly.lead.contact, { fullName: "Fenn Bailey", role: "", workEmail: null, emailVerificationStatus: "unverified", linkedinUrl: "https://linkedin.com/in/fenn" });
  // A guess with no LinkedIn link leaves nothing to contact the person with.
  assert.equal(toLead(company(), [contact({ full_name: "Fenn Bailey", email: "fenn@volantio.com", email_source: "guessed" })])!.lead.contact, undefined);
  const handleOnly = toLead(company({ source: "HackerNews_API", source_url: null, country: null, headcount_range: null, has_mx: null }), [contact({ handle: "fennb", profile_url: "https://news.ycombinator.com/user?id=fennb", role_title: "Show HN author" })])!;
  assert.equal(handleOnly.lead.contact, undefined);
  assert.equal(handleOnly.lead.source, "manual");
  assert.match(handleOnly.lead.notes!, /Show HN author: https:\/\/news\.ycombinator\.com\/user\?id=fennb/);
  assert.equal(handleOnly.lead.siteAuditInsight, null, "a DNS lookup that failed in Career OS is not reported as a problem");
  // An address with no source recorded is treated as a guess.
  assert.equal(toLead(company(), [contact({ email: "hello@volantio.com", email_source: null })])!.lead.contact, undefined);
});

test("a LinkedIn request already sent, a do-not-contact flag and an archived company are all respected", () => {
  const sentAt = new Date("2026-12-20T04:00:00Z");
  const sent = toLead(company(), [
    contact({ full_name: "Other Founder", linkedin_url: "https://www.linkedin.com/in/other" }),
    contact({ full_name: "Fenn Bailey", linkedin_url: "https://www.linkedin.com/in/fenn", outreach_stage: "LI_CONNECT_SENT", li_connect_sent_at: sentAt }),
  ])!;
  assert.equal(sent.lead.contact!.fullName, "Fenn Bailey", "the person already contacted stays the contact");
  assert.equal(sent.lead.contact!.linkedinConnectedAt, sentAt);
  const blocked = toLead(company(), [contact({ full_name: "Fenn Bailey", linkedin_url: "https://www.linkedin.com/in/fenn", email: "info@volantio.com", email_source: "website", do_not_contact: true })])!;
  assert.equal(blocked.lead.contact, undefined);
  assert.ok(!JSON.stringify(blocked.lead).includes("info@volantio.com"));
  assert.equal(toLead(company({ status: "ARCHIVED" }), []), null);
  assert.deepEqual(careerOsAuditFacts({ has_mx: true, has_spf: false, dmarc_policy: "missing" }), { dmarc: "missing", spf: "missing", page: null });
  assert.deepEqual(careerOsAuditFacts({ has_mx: false, has_spf: false, dmarc_policy: "missing" }), { dmarc: "unknown", spf: "unknown", page: null }, "a domain that takes no mail has no email finding");
});
