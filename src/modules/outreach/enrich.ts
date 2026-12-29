import { fetchPublicHtml } from "@/integrations/http";
import type { EligibilityKey, EmailVerificationKey } from "@/modules/outreach/constants";
import { detectEligibility } from "@/modules/outreach/eligibility";
import { safeUrl } from "@/modules/shared/text";

/**
 * Finds a company's decision maker without a paid lookup:
 * 1. the founders, their LinkedIn links and the open roles on the company's public YC page,
 * 2. email addresses printed on the company's own website (at most four requests),
 * 3. when the website prints none: the public email on the company's GitHub profile, then
 *    addresses that a web search for "@domain" shows printed on other public pages.
 * An address is never guessed from a name: a wrong guess bounces, and bounces hurt the sending
 * account. With no printed address the founder is kept for LinkedIn only.
 * Plain HTTP requests only. No browser is started.
 */

export type YcFounder = { fullName: string; title: string; /** The start of their own bio. Many list "Founder" as the title and say "CTO" only here. */ bio: string; linkedinUrl: string | null; twitterUrl: string | null; active: boolean };
export type YcJob = { title: string; location: string; visa: string; engineering: boolean; /** "6+ years", as YC prints it. */ minExperience: string; skills: string[] };
export type YcCompany = { name: string; website: string | null; /** The company's GitHub profile, when YC lists one. */ githubUrl: string | null; /** What the company does, in its own words. */ about: string; founders: YcFounder[]; jobs: YcJob[] };

const NAMED_ENTITIES: Record<string, string> = { quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", amp: "&" };
const decodeEntities = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(quot|apos|lt|gt|nbsp|amp));/gi, (whole, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name) return NAMED_ENTITIES[name.toLowerCase()]!;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const text = (value: unknown, max = 200) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A profile link, kept only when it really points at one of `hosts`. */
function profileUrl(raw: unknown, hosts: string[]): string | null {
  const value = text(raw, 500);
  const url = safeUrl(value && !/^https?:\/\//i.test(value) ? `https://${value}` : value);
  if (!url) return null;
  const host = new URL(url).hostname.toLowerCase();
  return hosts.some((h) => host === h || host.endsWith(`.${h}`)) ? url : null;
}

/** The public YC page of a company, from a YC or Work at a Startup link to the company or to one of its jobs. Null for any other link. */
export function ycCompanyUrl(jobUrl: string | null | undefined): string | null {
  const slug = /^https?:\/\/(?:www\.)?(?:ycombinator|workatastartup)\.com\/companies\/([a-z0-9][a-z0-9._-]*)/i.exec((jobUrl ?? "").trim())?.[1];
  return slug ? `https://www.ycombinator.com/companies/${slug.toLowerCase()}` : null;
}

/** Reads the data YC embeds in a company page: founders, their profile links and the open jobs. Null when the page has none. */
export function parseYcCompanyPage(html: string): YcCompany | null {
  const raw = /\sdata-page="([^"]+)"/.exec(html)?.[1];
  if (!raw) return null;
  let props: { company?: Record<string, unknown>; jobPostings?: unknown };
  try {
    props = (JSON.parse(decodeEntities(raw)) as { props?: typeof props }).props ?? {};
  } catch {
    return null;
  }
  const company = props.company;
  if (!company || typeof company !== "object") return null;
  const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]).filter((v) => v && typeof v === "object") : []);
  return {
    name: text(company.name),
    website: safeUrl(text(company.website, 500)),
    githubUrl: profileUrl(company.github_url, ["github.com"]),
    about: [text(company.one_liner, 300), text(company.long_description, 3000)].filter(Boolean).join("\n"),
    founders: list(company.founders)
      .map((f) => ({ fullName: text(f.full_name, 120), title: text(f.title, 120), bio: text(f.founder_bio, 300), linkedinUrl: profileUrl(f.linkedin_url, ["linkedin.com"]), twitterUrl: profileUrl(f.twitter_url, ["twitter.com", "x.com"]), active: f.is_active !== false }))
      .filter((f) => f.fullName),
    jobs: list(props.jobPostings)
      .map((j) => ({ title: text(j.title), location: text(j.location, 120), visa: text(j.visa, 120), engineering: j.role === "eng", minExperience: text(j.minExperience, 40), skills: (Array.isArray(j.skills) ? j.skills : []).map((s) => text(s, 40)).filter(Boolean).slice(0, 12) }))
      .filter((j) => j.title),
  };
}

const TECHNICAL = /\bcto\b|chief techn|technical (co-?)?founder|\b(head|vp|vice president) of engineering/i;
/** "co-founder and CTO", "CTO & co-founder": the current job, not "ex-CTO of somewhere else". */
const TECHNICAL_IN_BIO = /\b(co-?)?founder\s*(and|&|,|\/)\s*(the\s+)?cto\b|\bcto\s*(and|&|,|\/)\s*(co-?)?founder\b|\btechnical (co-?)?founder\b/i;
const founderRank = (f: YcFounder) =>
  TECHNICAL.test(f.title) ? 0 : TECHNICAL_IN_BIO.test(f.bio) ? 1 : /founder|\bceo\b|chief executive|owner|president/i.test(f.title) ? 2 : 3;

/** The person to write to: the CTO or technical co-founder first, then any other founder. People who have left are never picked. */
export function pickFounder(founders: YcFounder[]): YcFounder | null {
  return founders.filter((f) => f.active).sort((a, b) => founderRank(a) - founderRank(b))[0] ?? null;
}

/** "Per Diem is expanding and looking for a Next.js developer" becomes "Next.js developer". */
const roleFromJobTitle = (title: string) => title.replace(/^.*\b(?:looking for|hiring|seeking)\s+(?:an?\s+|our\s+)?/i, "").trim();

/** YC writes "US citizenship/visa not required" for open roles, which must not read as a citizenship rule. */
const jobText = (job: YcJob) => `${job.title}. ${job.location}. ${/not required/i.test(job.visa) ? "" : job.visa}`;

/**
 * The open role to mention: an engineering role someone outside the US can take. Null when there is
 * none, so the pitch never names a sales or marketing role, or one locked to one country.
 */
export function pickOpenRole(jobs: YcJob[]): { roleTitle: string; eligibility: EligibilityKey; job: YcJob } | null {
  const best = jobs.filter((job) => job.engineering).map((job) => ({ job, verdict: detectEligibility(jobText(job)) })).find((j) => !j.verdict.locked);
  const roleTitle = best ? roleFromJobTitle(best.job.title) : "";
  return best && roleTitle ? { roleTitle, eligibility: best.verdict.eligibility, job: best.job } : null;
}

// ---------- Emails on the company's own website ----------

const EMAIL = /[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9_])?@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
/** Addresses nobody reads, and placeholders from form examples. */
const JUNK = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|abuse|privacy|legal|security|dpo|gdpr|unsubscribe|bounces?|notifications?|billing|invoices?|accounts?|example|your(name|email)?|name|email|user(name)?|test|webmaster|sentry|admin)$/;
/** Inboxes read by the people who hire, best first. */
const HIRING_INBOXES = ["founders", "founder", "careers", "jobs", "hiring", "talent", "engineering", "recruiting", "work"];
/** General inboxes, best first. */
const GENERAL_INBOXES = ["hello", "hi", "hey", "team", "info", "contact", "office", "mail", "enquiries", "inquiries"];
/** Real inboxes that are the wrong place for a pitch. They are kept in the notes and never written to. */
const NEVER_PITCHED = ["sales", "support", "help", "press", "media", "partners", "partnerships", "marketing", "success", "feedback"];
const localPart = (email: string) => email.slice(0, email.indexOf("@"));
const isShared = (email: string) => [...HIRING_INBOXES, ...GENERAL_INBOXES, ...NEVER_PITCHED].includes(localPart(email));
/** True for an inbox several people read, such as careers@ or hello@. An email sent there greets the team, not one person. */
export const isSharedInbox = (email: string | null | undefined) => Boolean(email) && isShared(email!.toLowerCase());
const firstOf = (emails: string[], inboxes: string[]) => inboxes.map((name) => emails.find((e) => localPart(e) === name)).find(Boolean) ?? null;

/** Cloudflare hides addresses as hex, XOR-ed with the first byte. */
function decodeCloudflare(hex: string) {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i + 1 < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return out;
}

/** "jobs [at] acme [dot] com" and "jobs(at)acme(dot)com" as a normal address. Only the bracketed spellings: a bare "at" is just a word. */
const unhide = (text: string) => text.replace(/\s*[[({<]\s*at\s*[\])}>]\s*/gi, "@").replace(/\s*[[({<]\s*dot\s*[\])}>]\s*/gi, ".");

/**
 * Every address at the company's own domain that the page shows, in page order: mailto links,
 * plain text, "name [at] domain [dot] com" and Cloudflare-protected ones. Other domains and
 * no-reply addresses are left out.
 */
export function extractEmails(html: string, domain: string): string[] {
  const hidden = [...html.matchAll(/data-cfemail="([0-9a-f]{6,})"/gi)].map((m) => decodeCloudflare(m[1]!));
  const visible = unhide(decodeEntities(html).replace(/%40/gi, "@")).match(EMAIL) ?? [];
  const out = new Set<string>();
  for (const raw of [...hidden, ...visible]) {
    // Text inside a script often reads "\u003ehello@acme.com".
    const email = raw.toLowerCase().replace(/^(?:u00[0-9a-f]{2})+/, "").replace(/\.+$/, "");
    const at = email.indexOf("@");
    const host = email.slice(at + 1);
    if (at < 1 || (host !== domain && !host.endsWith(`.${domain}`)) || JUNK.test(email.slice(0, at))) continue;
    out.add(email);
  }
  return [...out];
}

function nameParts(fullName: string) {
  const words = fullName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z]/g, "")).filter(Boolean);
  return { first: words[0] ?? "", last: words.length > 1 ? words[words.length - 1]! : "" };
}

/** True when an address found on the website is this person's own. */
export function isPersonsEmail(email: string, fullName: string) {
  const { first, last } = nameParts(fullName);
  if (first.length < 2) return false;
  const local = localPart(email).replace(/[._-]/g, "");
  return [first, ...(last ? [`${first}${last}`, `${first[0]}${last}`, `${first}${last[0]}`, last] : [])].includes(local);
}

/**
 * The address to write to, from the ones the website really shows. An address is never made up.
 * 1. a person's own address, 2. a hiring or founders inbox, 3. a general inbox.
 * When the founder is known, only their own address counts as personal: a pitch that greets
 * the founder must not land in a colleague's inbox. Null when the site shows nothing usable.
 */
export function pickSiteEmail(emails: string[], founderName = ""): string | null {
  const personal = founderName ? emails.find((e) => isPersonsEmail(e, founderName)) : emails.find((e) => !isShared(e));
  return personal ?? firstOf(emails, HIRING_INBOXES) ?? firstOf(emails, GENERAL_INBOXES);
}

/** The pages most likely to print an address, after the homepage. `link` finds the page in the homepage's own links; `path` is tried when there is none. */
const SITE_PAGES = [
  { link: /career|jobs|join-?us|hiring|work-?with-?us/i, path: "/careers" },
  { link: /about|team|company/i, path: "/about" },
  { link: /contact/i, path: "/contact" },
];

/** The first link on the homepage that matches and stays on the company's own site. */
function linkedPage(homeHtml: string, domain: string, wanted: RegExp): string | null {
  for (const match of homeHtml.matchAll(/<a\s[^>]*href=["']([^"'#]+)["']/gi)) {
    const href = decodeEntities(match[1]!);
    if (!wanted.test(href) || /^(mailto|tel|javascript):/i.test(href)) continue;
    try {
      const url = new URL(href, `https://${domain}/`);
      const host = url.hostname.replace(/^www\./, "");
      if ((url.protocol === "https:" || url.protocol === "http:") && (host === domain || host.endsWith(`.${domain}`)) && url.pathname !== "/") return url.toString();
    } catch {
      // Not a link: try the next one.
    }
  }
  return null;
}

// ---------- Two more public sources, used only when the website prints no address ----------

/** Paths on github.com that are pages of GitHub itself, not a profile. */
const GITHUB_PAGES = new Set(["about", "apps", "collections", "contact", "customer-stories", "enterprise", "explore", "features", "login", "marketplace", "orgs", "pricing", "readme", "security", "settings", "signup", "site", "sponsors", "team", "topics", "trending"]);

/** The profile name in the first github.com link of a page or a URL: "acme" for "https://github.com/acme/repo". Null when there is none. */
export function githubLogin(htmlOrUrl: string | null | undefined): string | null {
  for (const match of (htmlOrUrl ?? "").matchAll(/(?:https?:)?\/\/(?:www\.)?github\.com\/([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)(?![a-z0-9-])/gi)) {
    const login = match[1]!.toLowerCase();
    if (!GITHUB_PAGES.has(login)) return login;
  }
  return null;
}

/**
 * The public email on a GitHub profile, from GitHub's public API. Only the address the profile
 * itself shows is read (no commit history), and it is kept only when it is at the company's own
 * domain, so a founder's personal mailbox is never used.
 */
async function githubEmail(login: string, domain: string, deps: EnrichDeps): Promise<string | null> {
  const profile = (await deps.fetchJson(`https://api.github.com/users/${encodeURIComponent(login)}`).catch(() => null)) as { email?: unknown } | null;
  return typeof profile?.email === "string" ? extractEmails(profile.email, domain)[0] ?? null : null;
}

/** Sites that sell or predict contact details. Their pages print guessed patterns such as "jdoe@acme.com", which are not real addresses. */
const CONTACT_DATABASES = /(^|\.)(rocketreach\.co|zoominfo\.com|apollo\.io|hunter\.io|contactout\.com|signalhire\.com|lusha\.com|leadiq\.com|email-format\.com|datanyze\.com|clearbit\.com|snov\.io|anymailfinder\.com|skrapp\.io|voilanorbert\.com|findymail\.com|seamless\.ai|uplead\.com|adapt\.io|aeroleads\.com|emailsherlock\.com|mailmeteor\.com|prospeo\.io|usebouncer\.com)$/i;

/**
 * Addresses at the company's domain that a web search result prints, each with the page it was on.
 * Contact-database sites are skipped, because they print predicted patterns rather than real addresses.
 */
export function searchResultEmails(html: string, domain: string): { email: string; source: string }[] {
  const out: { email: string; source: string }[] = [];
  for (const block of html.split(/class="result__a"/).slice(1)) {
    const link = decodeEntities(/href="([^"]+)"/.exec(block)?.[1] ?? "");
    let source: string | null = null;
    try {
      const url = new URL(link, "https://duckduckgo.com");
      source = safeUrl(url.searchParams.get("uddg") ?? url.toString());
    } catch {
      // No readable link: the result is skipped.
    }
    if (!source || CONTACT_DATABASES.test(new URL(source).hostname)) continue;
    const snippet = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(block)?.[1] ?? "";
    // The search page puts the matched words in <b> tags, which would split an address in two.
    for (const email of extractEmails(snippet.replace(/<[^>]+>/g, ""), domain)) if (!out.some((o) => o.email === email)) out.push({ email, source });
  }
  return out;
}

/**
 * The search site answers with a "prove you are human" page once it has seen about a dozen
 * automated questions. When that happens the search is left alone for half an hour: asking
 * again straight away only keeps the block in place, and the block is theirs to set.
 */
let searchPausedUntil = 0;
const isChallengePage = (html: string) => !html.includes('class="result__a"') && /anomaly|challenge-form|captcha/i.test(html);

const searchUrl = (domain: string) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`"@${domain}"`)}`;

// ---------- Putting it together ----------

export type EnrichDeps = {
  /** The HTML of a public page, or null when it cannot be read. */
  fetchHtml: (url: string) => Promise<string | null>;
  /** The JSON a public API answers with, or null when it cannot be read. */
  fetchJson: (url: string) => Promise<unknown>;
};

export type FoundContact = {
  contact: { fullName: string; role: string; workEmail: string | null; emailVerificationStatus: EmailVerificationKey; linkedinUrl: string | null };
  /** Where the address was read: the company's own site, its GitHub profile, or another public page found by a web search. Null when there is no address: the contact is for LinkedIn only. */
  emailSource: "website" | "github" | "search" | null;
  /** A more specific role and location rule from the YC job list, when the page has an open one. */
  role: { roleTitle: string; eligibility: EligibilityKey } | null;
  /** The company's own description and the picked role's requirements, for fit scoring and the resume. Null without a YC page. */
  description: string | null;
  /** Everything else worth keeping, as plain lines for the company's notes. */
  notes: string;
};

export const NOTES_HEADING = "Found automatically:";

const systemDeps: EnrichDeps = {
  fetchHtml: async (url) => (await fetchPublicHtml(url, 5000))?.html ?? null,
  fetchJson: async (url) => {
    const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; TechRadarHub/1.0)" }, signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    return response.json();
  },
};

/**
 * The addresses the company's website shows. Four pages at most, in this order, stopping at the
 * first one that shows any: the homepage, careers or jobs, about or team, contact.
 * Also the first GitHub profile linked from a page that was read.
 */
async function readSite(domain: string, deps: EnrichDeps): Promise<{ emails: string[]; github: string | null }> {
  const home = await deps.fetchHtml(`https://${domain}/`).catch(() => null);
  let github = githubLogin(home);
  const onHome = home ? extractEmails(home, domain) : [];
  if (onHome.length) return { emails: onHome, github };
  for (const page of SITE_PAGES) {
    const html = await deps.fetchHtml((home && linkedPage(home, domain, page.link)) ?? `https://${domain}${page.path}`).catch(() => null);
    github ??= githubLogin(html);
    const found = html ? extractEmails(html, domain) : [];
    if (found.length) return { emails: found, github };
  }
  return { emails: [], github };
}

/**
 * Looks for a contact for one company. The work email is only ever an address printed on the
 * company's own website; when there is none it stays empty and the founder is kept for LinkedIn.
 * Null when there is neither a founder with a LinkedIn link nor a usable address.
 * Never throws: an unreachable page counts as "nothing found".
 */
export async function findContact(company: { websiteUrl: string; jobUrl: string | null }, deps: EnrichDeps = systemDeps): Promise<FoundContact | null> {
  const domain = company.websiteUrl;
  const ycUrl = ycCompanyUrl(company.jobUrl);
  const [ycHtml, site] = await Promise.all([
    ycUrl ? deps.fetchHtml(ycUrl).catch(() => null) : null,
    readSite(domain, deps).catch(() => ({ emails: [] as string[], github: null })),
  ]);
  const emails = site.emails;
  const yc = ycHtml ? parseYcCompanyPage(ycHtml) : null;
  const founder = yc ? pickFounder(yc.founders) : null;

  let workEmail = pickSiteEmail(emails, founder?.fullName);
  let emailSource: FoundContact["emailSource"] = workEmail ? "website" : null;
  let foundOn = "the company's website";
  // The website printed nothing usable, so two more public places are read. Nothing is ever built from a name.
  const github = githubLogin(yc?.githubUrl) ?? site.github;
  if (!workEmail && github) {
    const onProfile = await githubEmail(github, domain, deps);
    workEmail = pickSiteEmail(onProfile ? [onProfile] : [], founder?.fullName);
    if (workEmail) [emailSource, foundOn] = ["github", `the public GitHub profile github.com/${github}`];
  }
  if (!workEmail && Date.now() >= searchPausedUntil) {
    const html = await deps.fetchHtml(searchUrl(domain)).catch(() => null);
    if (html && isChallengePage(html)) searchPausedUntil = Date.now() + 30 * 60_000;
    // Only shared inboxes are taken from a search: a person's address on someone else's page may be old, or a prediction.
    const shared = (html ? searchResultEmails(html, domain) : []).filter((hit) => isSharedInbox(hit.email));
    workEmail = pickSiteEmail(shared.map((hit) => hit.email));
    if (workEmail) [emailSource, foundOn] = ["search", `a public page found by web search (${shared.find((hit) => hit.email === workEmail)!.source}). It is not on the company's own site, so open that page and check it before you approve`];
  }
  if (!workEmail && !founder?.linkedinUrl) return null;

  const others = (yc?.founders ?? []).filter((f) => f.active && f !== founder).slice(0, 2);
  const unused = emails.filter((e) => e !== workEmail).slice(0, 6);
  const lines = [
    workEmail ? `${workEmail} was read from ${foundOn}.` : "No email address is printed on the company's website, its GitHub profile or in web search results, so this contact is for LinkedIn only.",
    founder?.twitterUrl && `${founder.fullName} on X: ${founder.twitterUrl}`,
    ...others.map((f) => `Also a founder: ${[f.fullName, f.title, f.linkedinUrl].filter(Boolean).join(", ")}`),
    unused.length > 0 && `Other addresses on the website: ${unused.join(", ")}`,
    yc && yc.jobs.length > 0 && `Open roles on YC: ${yc.jobs.slice(0, 4).map((j) => `${j.title} (${[j.location, j.visa].filter(Boolean).join(", ") || "no location given"})`).join("; ")}`,
  ].filter((line): line is string => Boolean(line));

  const picked = yc ? pickOpenRole(yc.jobs) : null;
  const description = yc ? [
    yc.about,
    picked && `Open role: ${picked.job.title}. ${[picked.job.location, picked.job.minExperience && `${picked.job.minExperience} of experience`, picked.job.skills.length > 0 && `Skills: ${picked.job.skills.join(", ")}`].filter(Boolean).join(". ")}.`,
  ].filter(Boolean).join("\n\n").slice(0, 8000) : "";

  return {
    contact: {
      fullName: founder?.fullName ?? "",
      role: founder ? (TECHNICAL.test(founder.title) || !TECHNICAL_IN_BIO.test(founder.bio) ? founder.title || "Founder" : "Co-founder & CTO") : "",
      workEmail,
      // "verified" means the company itself prints the address, on its site or its GitHub profile. No mailbox check is made.
      // An address that only another site prints stays "unverified".
      emailVerificationStatus: emailSource === "website" || emailSource === "github" ? "verified" : "unverified",
      linkedinUrl: founder?.linkedinUrl ?? null,
    },
    emailSource,
    role: picked && { roleTitle: picked.roleTitle, eligibility: picked.eligibility },
    description: description || null,
    notes: `${NOTES_HEADING}\n${lines.join("\n")}`.slice(0, 1800),
  };
}
