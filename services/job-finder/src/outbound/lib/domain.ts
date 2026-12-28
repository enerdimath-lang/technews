import { parse } from 'tldts';

/** Hosts whose domain says nothing about the company behind the link. */
const PLATFORMS = new Set([
  'github.com', 'gitlab.com', 'bitbucket.org', 'google.com', 'apple.com', 'youtube.com', 'youtu.be', 'twitter.com', 'x.com',
  'linkedin.com', 'facebook.com', 'instagram.com', 'medium.com', 'substack.com', 'dev.to', 'notion.site', 'notion.so',
  'npmjs.com', 'pypi.org', 'crates.io', 'huggingface.co', 'reddit.com', 'ycombinator.com', 'producthunt.com', 'linktr.ee',
  'wikipedia.org', 'arxiv.org', 'loom.com', 'discord.gg', 'discord.com', 't.me', 'telegram.org', 'bsky.app', 'mastodon.social',
  'microsoft.com', 'docker.com', 'wordpress.com', 'blogspot.com', 'gmail.com', 'chatgpt.com', 'openai.com', 'claude.ai',
  'visualstudio.com', 'readthedocs.io', 'gumroad.com', 'itch.io', 'steampowered.com', 'about.me', 'amazon.com'
]);

/**
 * URL, host or email domain -> registrable company domain. Returns null for
 * junk, IPs, shared platforms, and user sites such as foo.vercel.app.
 */
export function companyDomain(input: string | null | undefined): string | null {
  if (!input?.trim()) return null;
  const p = parse(input.trim().toLowerCase(), { allowPrivateDomains: true });
  if (!p.domain || p.isIp || p.isPrivate || !p.isIcann) return null;
  if (!/^[a-z0-9.-]+$/.test(p.domain) || PLATFORMS.has(p.domain)) return null;
  return p.domain;
}

/** Does "11-50" / "14" / "1,200" overlap 10-25 people? null when unknown. */
export function headcountFit(range: string | null | undefined): boolean | null {
  const nums = (range ?? '').replace(/,/g, '').match(/\d+/g)?.map(Number);
  if (!nums?.length) return null;
  const lo = nums[0]!;
  const hi = nums[1] ?? (/\+/.test(range!) ? Infinity : lo);
  return lo <= 25 && hi >= 10;
}

const EMAIL = /^[^\s@<>(),;:"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
export const cleanEmail = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return EMAIL.test(s) ? s : null;
};

/** first@domain, first.last@domain. Empty unless there's a usable real name. */
export function guessEmails(fullName: string | null, domain: string): string[] {
  const parts = (fullName ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .split(/\s+/).map(p => p.replace(/[^a-z]/g, '')).filter(Boolean);
  if (!parts.length || parts[0]!.length < 2) return [];
  const first = parts[0]!, last = parts.at(-1)!;
  return parts.length > 1 ? [`${first}@${domain}`, `${first}.${last}@${domain}`] : [`${first}@${domain}`];
}

export const isTimezone = (tz: unknown): tz is string => {
  if (typeof tz !== 'string' || !tz) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
};

const COUNTRY_TZ: Record<string, string> = {
  india: 'Asia/Kolkata', 'united states': 'America/New_York', usa: 'America/New_York', us: 'America/New_York',
  canada: 'America/Toronto', 'united kingdom': 'Europe/London', uk: 'Europe/London', ireland: 'Europe/Dublin',
  germany: 'Europe/Berlin', france: 'Europe/Paris', netherlands: 'Europe/Amsterdam', spain: 'Europe/Madrid',
  italy: 'Europe/Rome', sweden: 'Europe/Stockholm', poland: 'Europe/Warsaw', switzerland: 'Europe/Zurich',
  australia: 'Australia/Sydney', 'new zealand': 'Pacific/Auckland', singapore: 'Asia/Singapore',
  'united arab emirates': 'Asia/Dubai', israel: 'Asia/Jerusalem', japan: 'Asia/Tokyo', brazil: 'America/Sao_Paulo'
};
const WEST = /california|washington|oregon|nevada|san francisco|los angeles|seattle/i;
export function timezoneFor(country = '', region = ''): string | null {
  const tz = COUNTRY_TZ[country.trim().toLowerCase()] ?? null;
  return tz === 'America/New_York' && WEST.test(region) ? 'America/Los_Angeles' : tz;
}

// ── Countries ──
/** Where outreach is aimed. A company outside every region is still kept. */
export const REGIONS: Record<string, string[]> = {
  US: ['United States'], UK: ['United Kingdom'], CA: ['Canada'], AU: ['Australia', 'New Zealand'], SG: ['Singapore'], IN: ['India'],
  EU: ['Ireland', 'Germany', 'France', 'Netherlands', 'Spain', 'Italy', 'Sweden', 'Poland', 'Switzerland', 'Denmark', 'Norway', 'Finland',
    'Belgium', 'Austria', 'Portugal', 'Estonia', 'Czechia', 'Lithuania', 'Latvia', 'Romania', 'Greece', 'Hungary', 'Bulgaria', 'Croatia', 'Luxembourg']
};
export const regionOf = (country: string | null | undefined): string | null =>
  Object.keys(REGIONS).find(r => REGIONS[r]!.includes(country ?? '')) ?? null;

const ALIASES: [RegExp, string][] = [
  [/\b(united states|usa|u\.s\.a?\.?|us)\b|\b(california|new york|texas|washington|massachusetts|florida|colorado|illinois|georgia|oregon|utah|san francisco|los angeles|seattle|boston|austin|chicago|denver|atlanta|miami|palo alto|mountain view|brooklyn)\b|,\s*(CA|NY|TX|WA|MA|FL|CO|IL|GA|OR|UT|NC|VA|PA|NJ|OH|MI|AZ|MN|DC)\b/i, 'United States'],
  [/\b(united kingdom|uk|u\.k\.|england|scotland|wales|great britain|london|manchester|edinburgh|cambridge)\b/i, 'United Kingdom'],
  [/\b(canada|toronto|vancouver|montreal|ottawa|ontario|british columbia|quebec)\b/i, 'Canada'],
  [/\b(australia|sydney|melbourne|brisbane|perth)\b/i, 'Australia'],
  [/\bnew zealand|auckland|wellington\b/i, 'New Zealand'],
  [/\bsingapore\b/i, 'Singapore'],
  [/\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|delhi|gurgaon|gurugram|noida|kolkata|ahmedabad|kochi)\b/i, 'India'],
  [/\b(germany|deutschland|berlin|munich|hamburg)\b/i, 'Germany'], [/\b(france|paris|lyon)\b/i, 'France'],
  [/\b(netherlands|holland|amsterdam|rotterdam|utrecht)\b/i, 'Netherlands'], [/\b(ireland|dublin)\b/i, 'Ireland'],
  [/\b(spain|madrid|barcelona)\b/i, 'Spain'], [/\b(italy|milan|rome)\b/i, 'Italy'], [/\b(sweden|stockholm)\b/i, 'Sweden'],
  [/\b(poland|warsaw|krakow)\b/i, 'Poland'], [/\b(switzerland|zurich|geneva)\b/i, 'Switzerland'], [/\b(denmark|copenhagen)\b/i, 'Denmark'],
  [/\b(norway|oslo)\b/i, 'Norway'], [/\b(finland|helsinki)\b/i, 'Finland'], [/\b(belgium|brussels)\b/i, 'Belgium'],
  [/\b(austria|vienna)\b/i, 'Austria'], [/\b(portugal|lisbon|porto)\b/i, 'Portugal'], [/\b(estonia|tallinn)\b/i, 'Estonia'],
  [/\b(czechia|czech republic|prague)\b/i, 'Czechia'], [/\b(israel|tel aviv)\b/i, 'Israel'],
  [/\b(united arab emirates|uae|dubai|abu dhabi)\b/i, 'United Arab Emirates'], [/\b(japan|tokyo)\b/i, 'Japan'], [/\b(brazil|sao paulo|são paulo)\b/i, 'Brazil']
];
/** Country named in a free-text location such as "London, England" or "Austin, TX". */
export function countryOf(text: string | null | undefined): string | null {
  const s = (text ?? '').trim();
  if (!s) return null;
  // The last part of "City, Region, Country" is the most reliable, so try it first.
  for (const part of [s.split(/[;|]/)[0]!.split(',').at(-1)!, s]) {
    const hit = ALIASES.find(([re]) => re.test(part));
    if (hit) return hit[1];
  }
  return null;
}

const TLD_COUNTRY: Record<string, string> = {
  uk: 'United Kingdom', in: 'India', au: 'Australia', ca: 'Canada', sg: 'Singapore', nz: 'New Zealand', de: 'Germany', fr: 'France',
  nl: 'Netherlands', ie: 'Ireland', es: 'Spain', it: 'Italy', se: 'Sweden', pl: 'Poland', ch: 'Switzerland', dk: 'Denmark', no: 'Norway',
  fi: 'Finland', be: 'Belgium', at: 'Austria', pt: 'Portugal', ee: 'Estonia', cz: 'Czechia', jp: 'Japan', br: 'Brazil', us: 'United States'
};
/** acme.co.uk -> United Kingdom. Generic endings (.com, .io, .ai, .co) say nothing. */
export const countryFromDomain = (domain: string): string | null => TLD_COUNTRY[domain.split('.').at(-1)!] ?? null;

const COUNTRY_TZ_MORE: Record<string, string> = { denmark: 'Europe/Copenhagen', norway: 'Europe/Oslo', finland: 'Europe/Helsinki', belgium: 'Europe/Brussels',
  austria: 'Europe/Vienna', portugal: 'Europe/Lisbon', estonia: 'Europe/Tallinn', czechia: 'Europe/Prague' };
Object.assign(COUNTRY_TZ, COUNTRY_TZ_MORE);

/** One-click people search, used whenever no exact profile link is known. */
export const founderSearchUrl = (company: string): string =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`Founder ${company}`)}`;
