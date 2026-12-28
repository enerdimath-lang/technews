/**
 * One-click lookups for finding a real person to write to: the company's email
 * pattern on Hunter, likely hiring contacts on LinkedIn, and the company's own site.
 * Nothing here guesses an address: every link opens a search you read yourself.
 */

/** Hosts that carry other companies' listings. A link there says nothing about the employer's own domain. */
const JOB_BOARDS = /(^|\.)(linkedin\.com|indeed\.com|naukri\.com|glassdoor\.[a-z.]+|wellfound\.com|angel\.co|greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|myworkdayjobs\.com|bamboohr\.com|recruitee\.com|teamtailor\.com|breezy\.hr|jobvite\.com|icims\.com|keka\.com|zohorecruit\.[a-z.]+|remotive\.com|remoteok\.com|weworkremotely\.com|jobicy\.com|himalayas\.app|workingnomads\.com|arbeitnow\.com|remote\.co|ycombinator\.com|workatastartup\.com|reddit\.com|redd\.it|upwork\.com|freelancer\.com|unstop\.com|instahyre\.com|cutshort\.io|hirist\.tech|foundit\.in|x\.com|twitter\.com|t\.me|github\.com|notion\.site|google\.com|forms\.gle|typeform\.com)$/i;
/** Country endings where the registered name is the third part from the right, as in screamingfrog.co.uk. */
const TWO_PART_ENDINGS = /\.(co|com|org|net|ac|gov)\.[a-z]{2}$/i;

/** The registered domain of a link (resend.com, screamingfrog.co.uk), or null when the link is a job board's or is not a web address. */
export function companyDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
  if (!host.includes(".") || /^[\d.]+$/.test(host) || JOB_BOARDS.test(host)) return null;
  const parts = host.split(".");
  return parts.slice(TWO_PART_ENDINGS.test(host) ? -3 : -2).join(".");
}

export type LookupLinks = { domain: string | null; hunter: string | null; website: string | null; linkedin: string };

/** `domain` is used when the caller already knows it (the target-company directory); otherwise it is read from the link. */
export function lookupLinks(company: string, url: string | null | undefined, domain: string | null = companyDomain(url)): LookupLinks {
  // Brackets and "(Twilio)"-style suffixes confuse a people search.
  const name = company.replace(/\s*\(.*?\)\s*/g, " ").trim() || company;
  return {
    domain,
    hunter: domain ? `https://hunter.io/search/${domain}` : null,
    website: domain ? `https://${domain}` : null,
    linkedin: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${name} engineering manager OR recruiter`)}`,
  };
}
