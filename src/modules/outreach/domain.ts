/**
 * Sites that host a job listing or a profile. A link to one of them says nothing
 * about the company's own domain, so it must never become the dedupe key.
 */
const HOSTING_SITES = [
  "greenhouse.io", "lever.co", "ashbyhq.com", "workable.com", "wellfound.com", "angel.co", "ycombinator.com", "workatastartup.com",
  "linkedin.com", "x.com", "twitter.com", "facebook.com", "instagram.com", "github.com", "notion.site", "notion.so", "google.com",
  "producthunt.com", "crunchbase.com", "clutch.co", "indeed.com", "glassdoor.com", "remoteok.com", "remotive.com", "weworkremotely.com",
  "bit.ly", "t.co", "linktr.ee", "medium.com", "substack.com", "typeform.com", "airtable.com", "calendly.com",
];

/** Mailbox providers: an address there belongs to a person, not to a company. */
const MAILBOX_PROVIDERS = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "gmx.com", "zoho.com"]);

/**
 * The bare domain of a company website: "https://www.Acme.com/careers?x=1" becomes "acme.com".
 * Null for anything that is not a public company domain (job boards, social profiles, IP addresses, localhost).
 */
export function normalizeDomain(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim().toLowerCase();
  if (!text) return null;
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, "").replace(/^(www\d?|m)\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /^\d+(\.\d+){3}$/.test(host)) return null;
  if (HOSTING_SITES.some((site) => host === site || host.endsWith(`.${site}`))) return null;
  return host;
}

/**
 * A LinkedIn profile link that always opens: "linkedin.com/in/sam", "www.linkedin.com/in/sam" and
 * "http://linkedin.com/in/sam" all become "https://www.linkedin.com/in/sam" style links with https.
 * Null for anything that is not a LinkedIn address.
 */
export function normalizeLinkedinUrl(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text.replace(/^\/+/, "")}`);
    const host = url.hostname.toLowerCase();
    if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return null;
    url.protocol = "https:";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** The company domain of an email address, or null for personal mailboxes and malformed addresses. */
export function emailDomain(address: string | null | undefined): string | null {
  const match = /<?([^\s<>@]+)@([^\s<>@]+)>?\s*$/.exec((address ?? "").trim().toLowerCase());
  const domain = match ? normalizeDomain(match[2]) : null;
  return domain && !MAILBOX_PROVIDERS.has(domain) ? domain : null;
}

/** The plain address inside "Sam Lee <sam@acme.com>". */
export const emailAddress = (raw: string | null | undefined) => /([^\s<>@,;]+@[^\s<>@,;]+)/.exec((raw ?? "").trim().toLowerCase())?.[1] ?? null;

/** True when a reply from `fromDomain` belongs to the company at `companyDomain`: the same domain or a subdomain of it. */
export const sameCompanyDomain = (fromDomain: string, companyDomain: string) => fromDomain === companyDomain || fromDomain.endsWith(`.${companyDomain}`) || companyDomain.endsWith(`.${fromDomain}`);

/**
 * Keeps the first lead of each domain that has not been contacted before.
 * `known` holds every domain already in the database, so a company is never pitched twice.
 */
export function dedupeLeads<T extends { websiteUrl: string }>(leads: T[], known: Iterable<string>) {
  const seen = new Set(known);
  const fresh: (T & { domain: string })[] = [];
  const duplicates: string[] = [];
  const invalid: string[] = [];
  for (const lead of leads) {
    const domain = normalizeDomain(lead.websiteUrl);
    if (!domain) invalid.push(lead.websiteUrl);
    else if (seen.has(domain)) duplicates.push(domain);
    else {
      seen.add(domain);
      fresh.push({ ...lead, domain });
    }
  }
  return { fresh, duplicates, invalid };
}
