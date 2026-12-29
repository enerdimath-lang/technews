import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { extractEmails, findContact, githubLogin, isPersonsEmail, isSharedInbox, searchResultEmails, parseYcCompanyPage, pickFounder, pickOpenRole, pickSiteEmail, ycCompanyUrl, type EnrichDeps } from "@/modules/outreach/enrich";
import { enrichmentSchema } from "@/modules/outreach/service";

// Free enrichment: the YC page and the company's own website. No address is ever guessed.

/** A YC company page the way YC serves it: the data sits HTML-escaped in a data-page attribute. */
const ycPage = (company: object, jobPostings: object[] = []) =>
  `<html><body><div id="app" data-page="${JSON.stringify({ component: "Companies/ShowPage", props: { company, jobPostings } }).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></div></body></html>`;

const PER_DIEM = ycPage(
  { name: "Per Diem", website: "https://tryperdiem.com", founders: [
    { full_name: "Tomer Molovinsky", title: "Founder", is_active: true, linkedin_url: "https://www.linkedin.com/in/tomermolo", twitter_url: "https://twitter.com/tomermolo" },
    { full_name: "Doron Segal", title: "Co-founder & CTO", is_active: true, linkedin_url: "https://www.linkedin.com/in/doronsegal/", twitter_url: "javascript:alert(1)" },
    { full_name: "Gone Person", title: "CTO", is_active: false, linkedin_url: "https://www.linkedin.com/in/gone" },
    { full_name: "", title: "Founder" },
  ] },
  [
    { title: "Per Diem is expanding and looking for a Next.js developer", location: "Remote (US)", visa: "US citizen/visa only", role: "eng" },
    { title: "Per Diem is expanding and looking for a React Native developer", location: "Remote", visa: "US citizenship/visa not required", role: "eng" },
    { title: "Account Executive", location: "New York, NY", visa: "", role: "sales" },
  ],
);

/** A pretend internet: the pages that exist, and a record of every address that was asked for. */
const pages = (map: Record<string, string>, json: Record<string, unknown> = {}): EnrichDeps & { asked: string[] } => {
  const asked: string[] = [];
  return { asked, fetchHtml: async (url) => { asked.push(url); return map[url] ?? null; }, fetchJson: async (url) => { asked.push(url); return json[url] ?? null; } };
};
const search = (domain: string) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`"@${domain}"`)}`;
/** A search results page the way the search site serves it: a tracked link, then a snippet with the match in bold. */
const results = (items: { url: string; snippet: string }[]) => items.map((r) => `<div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(r.url)}&amp;rut=abc">Title</a><a class="result__snippet" href="#">${r.snippet}</a></div>`).join("\n");

test("a YC or Work at a Startup link becomes the company's YC page; other links do not", () => {
  assert.equal(ycCompanyUrl("https://www.ycombinator.com/companies/per-diem"), "https://www.ycombinator.com/companies/per-diem");
  assert.equal(ycCompanyUrl("https://ycombinator.com/companies/Per-Diem/jobs/Ep5mOGJ-next-js?x=1"), "https://www.ycombinator.com/companies/per-diem");
  assert.equal(ycCompanyUrl("https://www.workatastartup.com/companies/per-diem"), "https://www.ycombinator.com/companies/per-diem");
  for (const other of ["https://boards.greenhouse.io/acme/jobs/1", "https://www.ycombinator.com/jobs", "https://evil.example/?u=https://www.ycombinator.com/companies/x", "", null]) assert.equal(ycCompanyUrl(other), null, String(other));
});

test("the YC page gives the founders, their profile links and the open roles", () => {
  const yc = parseYcCompanyPage(PER_DIEM)!;
  assert.equal(yc.name, "Per Diem");
  assert.deepEqual(yc.founders.map((f) => f.fullName), ["Tomer Molovinsky", "Doron Segal", "Gone Person"]);
  assert.equal(yc.founders[1]!.linkedinUrl, "https://www.linkedin.com/in/doronsegal/");
  assert.equal(yc.founders[1]!.twitterUrl, null, "a link that is not an X profile is dropped");
  assert.equal(yc.jobs.length, 3);
  assert.equal(parseYcCompanyPage("<html><body>Not found</body></html>"), null);
  assert.equal(parseYcCompanyPage('<div data-page="{broken"></div>'), null);
});

test("the CTO is picked before other founders, and people who left are never picked", () => {
  const yc = parseYcCompanyPage(PER_DIEM)!;
  assert.equal(pickFounder(yc.founders)!.fullName, "Doron Segal");
  assert.equal(pickFounder(yc.founders.filter((f) => f.fullName !== "Doron Segal"))!.fullName, "Tomer Molovinsky");
  assert.equal(pickFounder(yc.founders.filter((f) => !f.active)), null);
  // On the real page both founders are titled "Founder", and only the bio says who the CTO is.
  const byBio = parseYcCompanyPage(ycPage({ name: "Per Diem", founders: [
    { full_name: "Tomer Molovinsky", title: "Founder", founder_bio: "After building products at OpenTable, where the ex-CTO of Resy hired me, I co-founded Per Diem." },
    { full_name: "Doron Segal", title: "Founder", founder_bio: "Hey, I'm Doron, co-founder and CTO of Per Diem." },
  ] }))!;
  assert.equal(pickFounder(byBio.founders)!.fullName, "Doron Segal");
});

test("the role named in the pitch is an open engineering role, never a US-only one", () => {
  const yc = parseYcCompanyPage(PER_DIEM)!;
  const open = pickOpenRole(yc.jobs)!;
  assert.deepEqual({ roleTitle: open.roleTitle, eligibility: open.eligibility }, { roleTitle: "React Native developer", eligibility: "check_required" });
  assert.equal(pickOpenRole(yc.jobs.slice(0, 1)), null, "the only role is Remote (US)");
  assert.equal(pickOpenRole(yc.jobs.slice(2)), null, "an engineer's pitch never names a sales role");
  assert.equal(pickOpenRole([]), null);
});

test("only the company's own addresses are read from a page, however they are written", () => {
  const html = `
    <a href="mailto:Hello@Acme.com?subject=Hi">Email us</a> <a href="mailto:jane%40acme.com">Jane</a>
    <p>careers&#64;acme.com, press@mail.acme.com. Not ours: someone@gmail.com, sam@otheracme.com, logo@2x.png</p>
    <a class="__cf_email__" data-cfemail="${[0x2a, ..."founders@acme.com"].map((c, i) => (i === 0 ? (c as number) : (c as string).charCodeAt(0) ^ 0x2a).toString(16).padStart(2, "0")).join("")}">[email&#160;protected]</a>
    <script>{"text":"\\u003eteam@acme.com"}</script> noreply@acme.com privacy@acme.com hello@acme.com`;
  assert.deepEqual(extractEmails(html, "acme.com").sort(), ["careers@acme.com", "founders@acme.com", "hello@acme.com", "jane@acme.com", "press@mail.acme.com", "team@acme.com"]);
  assert.deepEqual(extractEmails("<p>No addresses here</p>", "acme.com"), []);
});

test("addresses hidden as \"name [at] domain [dot] com\" are read, and a bare \"at\" is left alone", () => {
  const html = `<p>Apply: jobs [at] acme [dot] com or hiring(at)acme(dot)com. Founders {at} acme {dot} com. Meet us at acme.com today.</p>`;
  assert.deepEqual(extractEmails(html, "acme.com").sort(), ["founders@acme.com", "hiring@acme.com", "jobs@acme.com"]);
});

test("the address written to is a person's own, then a hiring or founders inbox, then a general one", () => {
  const all = ["info@acme.com", "hello@acme.com", "careers@acme.com", "founders@acme.com", "jane@acme.com", "support@acme.com"];
  assert.equal(pickSiteEmail(all), "jane@acme.com");
  assert.equal(pickSiteEmail(all.filter((e) => !e.startsWith("jane"))), "founders@acme.com");
  for (const hiring of ["careers", "jobs", "hiring", "talent", "engineering"]) assert.equal(pickSiteEmail(["hello@acme.com", `${hiring}@acme.com`]), `${hiring}@acme.com`);
  assert.equal(pickSiteEmail(["info@acme.com", "team@acme.com", "hello@acme.com"]), "hello@acme.com");
  assert.equal(pickSiteEmail(["support@acme.com", "sales@acme.com", "press@acme.com"]), null, "support, sales and press inboxes are never pitched");
  assert.equal(pickSiteEmail([]), null);
  // With a known founder, only the founder's own address counts as personal.
  assert.equal(pickSiteEmail(all, "Doron Segal"), "founders@acme.com", "a colleague's inbox is not greeted with the founder's name");
  assert.equal(pickSiteEmail([...all, "dsegal@acme.com"], "Doron Segal"), "dsegal@acme.com");
  assert.equal(isPersonsEmail("doron.segal@tryperdiem.com", "Doron Segal"), true);
  assert.equal(isPersonsEmail("hello@tryperdiem.com", "Doron Segal"), false);
  for (const inbox of ["careers@acme.com", "Founders@acme.com", "hello@acme.com", "support@acme.com"]) assert.equal(isSharedInbox(inbox), true, inbox);
  for (const own of ["doron@acme.com", "d.segal@acme.com", null, ""]) assert.equal(isSharedInbox(own), false, String(own));
});

const PER_DIEM_URL = "https://www.ycombinator.com/companies/per-diem";
const perDiem = { websiteUrl: "tryperdiem.com", jobUrl: PER_DIEM_URL };
/** Every way of writing an address that a name alone could suggest. None of these may ever appear unless the site prints it. */
const GUESSES = ["doron@tryperdiem.com", "doron.segal@tryperdiem.com", "dsegal@tryperdiem.com", "segal@tryperdiem.com", "tomer@tryperdiem.com", "tomer.molovinsky@tryperdiem.com"];

test("an address is never guessed: a founder with no printed address is saved for LinkedIn only", async () => {
  const sites: Record<string, string>[] = [
    {},
    { "https://tryperdiem.com/": "<p>No addresses. Use the form.</p>", "https://tryperdiem.com/careers": "<p>Apply on our job board.</p>", "https://tryperdiem.com/about": "<p>Doron Segal, CTO. Tomer Molovinsky, CEO.</p>", "https://tryperdiem.com/contact": "<form></form>" },
    { "https://tryperdiem.com/": "Write to press@tryperdiem.com or support@tryperdiem.com" },
  ];
  for (const site of sites) {
    const found = (await findContact(perDiem, pages({ [PER_DIEM_URL]: PER_DIEM, ...site })))!;
    assert.deepEqual(found.contact, { fullName: "Doron Segal", role: "Co-founder & CTO", workEmail: null, emailVerificationStatus: "unverified", linkedinUrl: "https://www.linkedin.com/in/doronsegal/" });
    assert.equal(found.emailSource, null);
    for (const guess of GUESSES) assert.ok(!`${found.contact.workEmail} ${found.notes} ${found.description}`.includes(guess), `${guess} was made up`);
    assert.match(found.notes, /LinkedIn only/);
    // The app accepts it as it is, so the founder reaches the LinkedIn queue with drafts written.
    const saved = enrichmentSchema.parse({ companyId: "00000000-0000-4000-8000-000000000000", contact: found.contact });
    assert.equal(saved.contact.workEmail, null);
    assert.equal(saved.contact.linkedinUrl, "https://www.linkedin.com/in/doronsegal/");
  }
});

test("every address in a result was printed on a page that was read", async () => {
  const site = { "https://tryperdiem.com/": '<a href="/join-us">Careers</a>', "https://tryperdiem.com/join-us": "Send your CV to careers@tryperdiem.com. Press: press@tryperdiem.com" };
  const found = (await findContact(perDiem, pages({ [PER_DIEM_URL]: PER_DIEM, ...site })))!;
  const printed = new Set(Object.values(site).flatMap((html) => extractEmails(html, "tryperdiem.com")));
  for (const address of `${found.contact.workEmail} ${found.notes} ${found.description}`.match(/[a-z0-9._%+-]+@tryperdiem\.com/g) ?? []) assert.ok(printed.has(address), `${address} is not on the site`);
  assert.equal(found.contact.workEmail, "careers@tryperdiem.com");
  assert.equal(found.contact.emailVerificationStatus, "verified");
  assert.equal(found.contact.fullName, "Doron Segal", "the founder and LinkedIn link are still saved");
  assert.match(found.notes, /careers@tryperdiem\.com was read from the company's website/);
  assert.match(found.notes, /Other addresses on the website: press@tryperdiem\.com/);
  assert.match(found.notes, /Also a founder: Tomer Molovinsky, Founder, https:\/\/www\.linkedin\.com\/in\/tomermolo/);
  assert.equal(found.role?.roleTitle, "React Native developer");
});

test("careers, about and contact pages are read in that order, four requests at most, stopping at the first address", async () => {
  // Nothing anywhere: the homepage and the three default paths are tried, and no more.
  const empty = pages({ "https://acme.io/": "<p>Hi</p>" });
  assert.equal(await findContact({ websiteUrl: "acme.io", jobUrl: null }, empty), null);
  assert.deepEqual(empty.asked, ["https://acme.io/", "https://acme.io/careers", "https://acme.io/about", "https://acme.io/contact", search("acme.io")], "four site pages, then one web search, and no more");

  // The homepage's own links are followed, and a jobs page counts as the careers page.
  const linked = pages({ "https://acme.io/": '<a href="https://boards.greenhouse.io/acme">Jobs board</a><a href="/jobs">Jobs</a><a href="/our-team">Team</a>', "https://acme.io/jobs": "<p>See the board.</p>", "https://acme.io/our-team": "Say hello@acme.io" });
  const found = (await findContact({ websiteUrl: "acme.io", jobUrl: null }, linked))!;
  assert.deepEqual(linked.asked, ["https://acme.io/", "https://acme.io/jobs", "https://acme.io/our-team"], "a link to another site is not followed, and the search stops once an address is found");
  assert.deepEqual(found.contact, { fullName: "", role: "", workEmail: "hello@acme.io", emailVerificationStatus: "verified", linkedinUrl: null });

  for (const [path, address] of [["/careers", "careers@acme.io"], ["/careers", "founders@acme.io"], ["/contact", "hello@acme.io"]] as const) {
    const one = (await findContact({ websiteUrl: "acme.io", jobUrl: null }, pages({ [`https://acme.io${path}`]: `Email ${address}` })))!;
    assert.equal(one.contact.workEmail, address, `${address} on ${path}`);
  }
  // An address on the homepage ends the search at one request.
  const home = pages({ "https://acme.io/": "jobs@acme.io" });
  assert.equal((await findContact({ websiteUrl: "acme.io", jobUrl: null }, home))!.contact.workEmail, "jobs@acme.io");
  assert.deepEqual(home.asked, ["https://acme.io/"]);
});

test("the founder's own printed address wins, and nothing found at all means no contact", async () => {
  const onSite = (await findContact(perDiem, pages({ [PER_DIEM_URL]: PER_DIEM, "https://tryperdiem.com/": "hello@tryperdiem.com dsegal@tryperdiem.com" })))!;
  assert.equal(onSite.contact.workEmail, "dsegal@tryperdiem.com");
  assert.equal(onSite.contact.emailVerificationStatus, "verified");
  assert.equal(await findContact({ websiteUrl: "acme.agency", jobUrl: "https://boards.greenhouse.io/acme/jobs/1" }, pages({})), null);
  const broken: EnrichDeps = { fetchHtml: async () => { throw new Error("network down"); }, fetchJson: async () => { throw new Error("network down"); } };
  assert.equal(await findContact({ websiteUrl: "acme.agency", jobUrl: "https://www.ycombinator.com/companies/acme" }, broken), null);
});

test("with nothing on the website, the company's own GitHub profile email is used when it is at the company's domain", async () => {
  assert.equal(githubLogin("https://github.com/Firecrawl/firecrawl"), "firecrawl");
  assert.equal(githubLogin('<a href="https://github.com/features">x</a> <a href="//github.com/acme-io">GitHub</a>'), "acme-io");
  assert.equal(githubLogin("https://gist.github.com/x https://notgithub.com/acme"), null);
  assert.equal(githubLogin(null), null);

  const api = "https://api.github.com/users/acme-io";
  const site = { "https://acme.io/": '<a href="https://github.com/acme-io">GitHub</a>' };
  const org = pages(site, { [api]: { login: "acme-io", type: "Organization", email: "Hello@Acme.io" } });
  const found = (await findContact({ websiteUrl: "acme.io", jobUrl: null }, org))!;
  assert.equal(found.contact.workEmail, "hello@acme.io");
  assert.equal(found.contact.emailVerificationStatus, "verified");
  assert.equal(found.emailSource, "github");
  assert.match(found.notes, /hello@acme\.io was read from the public GitHub profile github\.com\/acme-io/);
  assert.ok(org.asked.includes(api) && !org.asked.includes(search("acme.io")), "the search is skipped once an address is found");

  // A personal mailbox, a no-reply address or no public email at all: nothing is taken from the profile.
  for (const email of ["sam.lee@gmail.com", "12345+sam@users.noreply.github.com", "noreply@acme.io", null, 42]) {
    assert.equal(await findContact({ websiteUrl: "acme.io", jobUrl: null }, pages(site, { [api]: { email } })), null, String(email));
  }
  // Only the profile is asked for: no commit history, no events.
  assert.deepEqual(org.asked.filter((u) => u.includes("github.com")), [api]);
  // The website's own address always wins, and then GitHub is not asked at all.
  const own = pages({ "https://acme.io/": 'careers@acme.io <a href="https://github.com/acme-io">GitHub</a>' }, { [api]: { email: "hello@acme.io" } });
  assert.equal((await findContact({ websiteUrl: "acme.io", jobUrl: null }, own))!.contact.workEmail, "careers@acme.io");
  assert.deepEqual(own.asked, ["https://acme.io/"]);
});

test("a web search only supplies shared inboxes printed on real pages, with the page named for checking", async () => {
  const page = results([
    { url: "https://rocketreach.co/acme-email-format", snippet: "Acme uses first@acme.io, e.g. careers@<b>acme.io</b> and jdoe@acme.io" },
    { url: "https://www.prnewswire.com/acme-raises", snippet: "Media: jane.doe<b>@acme.io</b>. Jobs: jobs<b>@acme.io</b>. Other: hello@other.io, noreply@acme.io" },
    { url: "https://blog.example.com/tools", snippet: "Contact hello@acme.io" },
  ]);
  assert.deepEqual(searchResultEmails(page, "acme.io"), [
    { email: "jane.doe@acme.io", source: "https://www.prnewswire.com/acme-raises" },
    { email: "jobs@acme.io", source: "https://www.prnewswire.com/acme-raises" },
    { email: "hello@acme.io", source: "https://blog.example.com/tools" },
  ], "the contact-database result is skipped, with its predicted addresses");
  assert.deepEqual(searchResultEmails("<html>No results</html>", "acme.io"), []);

  const found = (await findContact(perDiem, pages({ [PER_DIEM_URL]: PER_DIEM, [search("tryperdiem.com")]: results([
    { url: "https://rocketreach.co/per-diem", snippet: "doron@tryperdiem.com dsegal@tryperdiem.com" },
    { url: "https://www.restaurantnews.com/per-diem", snippet: "Reach Doron at doron.segal<b>@tryperdiem.com</b> or the team at hello<b>@tryperdiem.com</b>" },
  ]) })))!;
  assert.equal(found.contact.workEmail, "hello@tryperdiem.com", "a person's address on someone else's page is not used");
  assert.equal(found.contact.emailVerificationStatus, "unverified", "the company does not print it itself");
  assert.equal(found.emailSource, "search");
  assert.match(found.notes, /hello@tryperdiem\.com was read from a public page found by web search \(https:\/\/www\.restaurantnews\.com\/per-diem\)\. It is not on the company's own site/);
  assert.equal(found.contact.fullName, "Doron Segal");
  // Only a contact database lists it: still LinkedIn only.
  const none = (await findContact(perDiem, pages({ [PER_DIEM_URL]: PER_DIEM, [search("tryperdiem.com")]: results([{ url: "https://www.zoominfo.com/c/per-diem", snippet: "hello@tryperdiem.com doron@tryperdiem.com" }]) })))!;
  assert.equal(none.contact.workEmail, null);
});

test("the module can no longer build an address from a name", async () => {
  const enrich = await import("@/modules/outreach/enrich");
  assert.equal("emailPatterns" in enrich, false);
  const source = await readFile(new URL("../src/modules/outreach/enrich.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /likely_valid|"pattern"/, "no guessed-address path is left in the code");
});
