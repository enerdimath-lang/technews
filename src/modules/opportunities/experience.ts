import type { RoleTypeKey } from "@/modules/shared/constants";

/**
 * The experience band you are looking for: roles that ask for 1 to 3 years.
 * Freelance leads are judged on the work, not on years, so they are never penalised.
 * The Job Finder service uses the same band (services/job-finder/src/config/keywords.js).
 */
export const EXPERIENCE_BAND = { min: 1, max: 3 } as const;
/** A listing that states this many years or more is left out of the daily shortlist. */
const EXCLUDE_FROM_YEARS = 5;

// Not /i: scraped text often glues the next word on ("2+ YearsEmployment Type").
const YEARS = /(?<!\d)(\d{1,2})\s*(?:(?:-|–|—|to)\s*(\d{1,2})\s*)?(\+)?\s*(?:[Yy](?:ears?|rs?)(?![a-z])|Y(?:EARS?|RS?)\b)/g;
const NOT_A_REQUIREMENT = /^['’]?\s*(?:ago|old|of age|in business|of history|history|anniversary)/i;
const AFTER = /^['’]?\s*(?:in|with|working|building|of)\b/i;

/**
 * The years of experience a listing asks for: { min, max } with max null for "3+ years", or null when none is stated.
 * "Founded 20 years ago" and "18 years of age" are not requirements. In a title (`trusted`) any number of years counts.
 */
export function parseExperience(text: string, trusted = false): { min: number; max: number | null } | null {
  for (const m of text.matchAll(YEARS)) {
    const end = m.index + m[0].length;
    // Only the same sentence counts: "Trusted for 25 years. 2+ years of experience".
    const after = text.slice(end, end + 60).replace(/^\.\s*(?=exp)/i, " ").split(/[.!?;\n]/)[0]!;
    const before = text.slice(Math.max(0, m.index - 40), m.index).split(/[.!?;\n]/).pop()!;
    if (NOT_A_REQUIREMENT.test(after)) continue;
    if (!trusted && !/experience|\bexp\b/i.test(before + after) && !(m[3] && AFTER.test(after))) continue;
    const min = Number(m[1]);
    return { min, max: m[3] ? null : Number(m[2] ?? min) };
  }
  return null;
}

/** Whole words only, so "lead" does not match "Leadership" and "head" does not match "Headless". */
const SENIOR_TITLE = /(?<![a-z])(?:senior|sr\.?|lead|principal|staff|director|head|vp|chief)(?![a-z])/i;

export type ExperienceFit = {
  /** Points added to (or taken from) the keyword score. */
  adjust: number;
  /** The highest score a listing like this may have, whoever scored it. */
  cap: number;
  /** True when the listing states 5 or more years: it is not saved by the daily sync. */
  exclude: boolean;
  /** A sentence for the match reason, or "". */
  note: string;
};

const years = (need: { min: number; max: number | null }) => (need.max === null ? `${need.min}+ years` : need.max === need.min ? `${need.min} ${need.min === 1 ? "year" : "years"}` : `${need.min} to ${need.max} years`);

/** How a listing's stated experience, or its title's seniority, sits against the 1 to 3 year band. */
export function experienceFit(title: string, description: string, roleType: RoleTypeKey): ExperienceFit {
  if (roleType === "FREELANCE") return { adjust: 0, cap: 100, exclude: false, note: "" };
  const plainTitle = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const need = parseExperience(plainTitle, true) ?? parseExperience(description);
  if (need) {
    if (need.min >= EXCLUDE_FROM_YEARS) return { adjust: -45, cap: 30, exclude: true, note: ` Asks for ${years(need)} of experience: well above your 1 to 3 year range.` };
    if (need.min > EXPERIENCE_BAND.max) return { adjust: -25, cap: 55, exclude: false, note: ` Asks for ${years(need)} of experience: above your 1 to 3 year range.` };
    if (need.max !== null && need.max < EXPERIENCE_BAND.min) return { adjust: -10, cap: 70, exclude: false, note: ` Asks for ${years(need)} of experience: below your 1 to 3 year range.` };
    return { adjust: 8, cap: 100, exclude: false, note: ` Asks for ${years(need)} of experience: inside your 1 to 3 year range.` };
  }
  if (SENIOR_TITLE.test(plainTitle)) return { adjust: -30, cap: 55, exclude: false, note: " The title is a senior level and no years are stated." };
  return { adjust: 0, cap: 100, exclude: false, note: "" };
}
