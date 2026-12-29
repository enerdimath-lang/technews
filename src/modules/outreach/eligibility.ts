import type { EligibilityKey, RegionKey } from "@/modules/outreach/constants";

/**
 * Wording that means someone working from India cannot take the role, even as a contractor:
 * US payroll (W2), citizenship, clearance, or a hard "must live in" rule.
 */
const LOCKED = [
  /\b(us|u\.s\.|usa|united states)[- ]?(only|based only|residents? only|citizens? only|persons? only)\b/i,
  /\b(only|must be|must reside|must live|must be located|must be based|candidates based|applicants based)\s+(in|within)\s+(the\s+)?(us|u\.s\.|usa|united states|uk|u\.k\.|united kingdom|eu|european union|europe|eea|canada)\b(?!\s*(or|and|\/|,)\s*(anywhere|worldwide|international))/i,
  /\bw-?2\b/i,
  /\b(us|u\.s\.) (citizen(ship)?|work authori[sz]ation)\b/i,
  /\b(authori[sz]ed|eligible|legally (able|permitted)|right) to work in (the\s+)?(us|u\.s\.|usa|united states|uk|u\.k\.|united kingdom|eu|european union)\b/i,
  /\b(security clearance|green card|no visa sponsorship|cannot sponsor|unable to sponsor|do(es)? not sponsor)\b/i,
  /\b(uk|u\.k\.|eu|eea|europe|canada)[- ]only\b/i,
  /\bremote\s*\((us|usa|u\.s\.|united states|uk|canada)( only)?\)/i,
];

const WORLDWIDE = /\b(worldwide|work from anywhere|anywhere in the world|remote[- ]?(global(ly)?|anywhere|international)|global(ly)? remote|fully distributed|any time ?zone|all time ?zones|location[- ]agnostic)\b/i;
const EOR = /\b(deel|remote\.com|oyster ?hr|rippling global|employer of record|\beor\b|papaya global|globalization partners)\b/i;
const CONTRACTOR = /\b(contractors?|contract[- ]to[- ]hire|freelance(rs?)?|consultants?|part[- ]time|retainer|hourly|b2b contract|independent)\b/i;

export type Eligibility = { eligibility: EligibilityKey; /** True when the listing rules out working from India. */ locked: boolean; reason: string };

/**
 * Reads a listing's title, location and description. A worldwide statement wins over a
 * location rule ("US or anywhere"), and a contractor option keeps a US-based listing open.
 */
export function detectEligibility(text: string): Eligibility {
  const worldwide = WORLDWIDE.test(text);
  const eor = EOR.test(text);
  const contractor = CONTRACTOR.test(text);
  const lock = LOCKED.find((pattern) => pattern.test(text));
  // W2 and clearance rules are about the kind of employment, so nothing softens them.
  const hardLock = /\bw-?2\b|security clearance|\b(us|u\.s\.) citizen/i.test(text);
  if (lock && (hardLock || !(worldwide || eor))) {
    return { eligibility: "check_required", locked: true, reason: `The listing says "${lock.exec(text)![0].trim()}".` };
  }
  if (worldwide) return { eligibility: "worldwide_confirmed", locked: false, reason: "The listing says it is open worldwide." };
  if (eor) return { eligibility: "eor_signal", locked: false, reason: "The listing mentions an employer-of-record service." };
  if (contractor) return { eligibility: "contractor_friendly", locked: false, reason: "The listing is open to contractors or part-time work." };
  return { eligibility: "check_required", locked: false, reason: "The listing does not say where you must live." };
}

const UK = /\b(uk|u\.k\.|united kingdom|england|scotland|wales|london|manchester|edinburgh|bristol|leeds|gmt|bst)\b/i;
const EU = /\b(eu|europe(an)?|emea|germany|berlin|munich|france|paris|netherlands|amsterdam|spain|madrid|barcelona|portugal|lisbon|ireland|dublin|sweden|stockholm|denmark|copenhagen|poland|warsaw|italy|milan|austria|vienna|belgium|finland|estonia|tallinn|cet|cest)\b/i;
// Upper case only: lower-case "us" is the pronoun.
const US_CODES = /\b(US|U\.S\.|USA|NYC|SF|EST|EDT|PST|PDT|CST)\b/;
const US_NAMES = /\b(united states|america|new york|san francisco|bay area|los angeles|seattle|austin|boston|chicago|denver|miami)\b/i;

/** Where a company keeps its working hours, guessed from a location line. GLOBAL when it does not say. */
export function detectRegion(location: string): RegionKey {
  if (UK.test(location)) return "UK";
  if (EU.test(location)) return "EU";
  if (US_CODES.test(location) || US_NAMES.test(location)) return "US";
  return "GLOBAL";
}
