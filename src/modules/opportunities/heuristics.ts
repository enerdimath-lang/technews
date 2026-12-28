import type { CompanySizeKey, RoleTypeKey } from "@/modules/shared/constants";
import { OFF_TARGET_TITLES, SKILL_GROUPS } from "@/modules/shared/profile";
import { experienceFit } from "@/modules/opportunities/experience";

const ROLE_LABELS: [RegExp, RoleTypeKey][] = [
  [/^freelance(r)?$/, "FREELANCE"], [/^part time$/, "PART_TIME"],
  [/^(contract(or)?|temporary|fixed term)$/, "CONTRACT"], [/^full time$/, "FULL_TIME"],
];

/** Job boards that state the employment type have it saved as the first line of the description. */
export function labelledRoleType(description: string): RoleTypeKey | null {
  const label = description.split("\n", 1)[0]!.trim().toLowerCase().replace(/[-_]/g, " ");
  return ROLE_LABELS.find(([pattern]) => pattern.test(label))?.[1] ?? null;
}

const CONTRACT = /(?<!smart )\bcontract(or)?\b(?! (management|testing|law|negotiations?|reviews?|intelligence|analysis|lifecycle|administration))|\bc2c\b|\bcorp[- ]to[- ]corp\b|\bfixed[- ]term\b/i;
const HOURLY = /\b(hourly (rate|contract|basis|gig|project|pay)|paid hourly|per[- ]hour basis)\b/i;
const PART_TIME = /\bpart[- ]?time\b/i;

/** Order of trust: the title, the board's own label, then the opening of the description. */
export function detectRoleType(title: string, description = ""): RoleTypeKey {
  if (/\bfreelanc|\bgig\b|\bproject[- ]based\b/i.test(title)) return "FREELANCE";
  if (PART_TIME.test(title)) return "PART_TIME";
  if (CONTRACT.test(title) || /\bhourly\b/i.test(title)) return "CONTRACT";
  const label = labelledRoleType(description);
  if (label) return label;
  const opening = description.slice(0, 600);
  if (/\bfreelance(r|rs)?\b(?! (marketplace|platform|network))|\b(paid|short[- ]term|one[- ]off) gig\b|\bproject[- ]based (work|role|contract|basis|engagement|gig)\b/i.test(opening)) return "FREELANCE";
  if (PART_TIME.test(opening)) return "PART_TIME";
  if (CONTRACT.test(opening) || HOURLY.test(description)) return "CONTRACT";
  return "FULL_TIME";
}

export function detectCompanySize(text: string): CompanySizeKey | null {
  if (/\bfortune (100|500)\b|\b[1-9]\d?,\d{3}\+? (employees|people)\b/i.test(text)) return "ENTERPRISE";
  if (/\bYC [SWFX]\d{2}\b|\b(pre-)?seed\b|\bfounding (engineer|team|\w+ engineer)\b|\bearly[- ]stage\b|\bseries a\b|\bsmall team\b|\bteam of ([2-9]|[1-4]\d)\b/i.test(text)) return "SMALL_STARTUP";
  if (/\bseries [b-e]\b/i.test(text)) return "MID_SIZE";
  return null;
}

/** Points lost when someone in India probably cannot take the job. */
function locationPenalty(location: string, description: string) {
  if (/\b(india|hyderabad|bangalore|bengaluru|worldwide|anywhere|global(ly)?)\b/i.test(location)) return 0;
  if (/\b(must (be|reside|live) (based )?in the (us|united states|uk|eu)|us citizen(ship)?|security clearance|no visa sponsorship)\b/i.test(description)) return 35;
  if (/\bon-?site\b|\bhybrid\b|\bin[- ]person\b|\bonly\b/i.test(location)) return 35;
  if (/\b(us|usa|u\.s\.a?|united states|uk|eu|europe|canada|americas?|latam)\b/i.test(location)) return 25;
  if (/^remote \((?!.*\b(any\w*|apac|asia|emea|world|time ?zones?|utc|gmt)\b)/i.test(location)) return 25;
  return 0;
}

/** An email or X/Telegram handle, including the usual "name [at] company [dot] com" spelling. */
export function extractContact(text: string): string | null {
  const plain = text
    .replace(/\s*[[({<]\s*at\s*[\])}>]\s*/gi, "@")
    .replace(/\s*[[({<]\s*dot\s*[\])}>]\s*/gi, ".");
  const email = /\b[a-z0-9][\w.+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/i.exec(plain)?.[0];
  if (email) return email;
  const handle = /\b(?:twitter|telegram|x\.com|dm(?: me)?(?: on x)?|t\.me)\b[:\s/]*@?([a-z0-9_]{3,30})\b/i.exec(plain);
  return handle && /@|\.com\/|t\.me\//i.test(handle[0]) ? `@${handle[1]}` : null;
}

const clamp = (n: number) => Math.max(1, Math.min(100, Math.round(n)));

/** Small teams get a fixed boost so they sort above equal matches at larger companies. */
export const boostForSize = (score: number, size: CompanySizeKey | null) =>
  clamp(score + (size === "SMALL_STARTUP" ? 8 : size === "ENTERPRISE" ? -4 : 0));

export function basicJobScore(job: { title: string; location: string; description: string }) {
  const text = `${job.title}\n${job.description}`;
  const matched = SKILL_GROUPS.filter((g) => g.pattern.test(text));
  let score = 12 + matched.reduce((sum, g) => sum + g.weight, 0);
  if (matched.some((g) => g.pattern.test(job.title))) score += 10;
  if (/\b(engineer|developer|full[- ]?stack|seo|growth|automation|marketing technolog\w+|architect)\b/i.test(job.title)) score += 6;
  else score -= 15;
  if (/\b(india|hyderabad|worldwide|anywhere|global)\b/i.test(job.location)) score += 8;
  const penalty = locationPenalty(job.location, job.description);
  const titleSkill = matched.some((g) => g.name !== "Full-stack" && g.pattern.test(job.title));
  const offTarget = !titleSkill && OFF_TARGET_TITLES.test(job.title);
  const roleType = detectRoleType(job.title, job.description);
  // Roles asking for 1 to 3 years move up; 4 or more years, or a senior title, move down. Freelance leads are left alone.
  const experience = experienceFit(job.title, job.description, roleType);
  score = Math.min(Math.min(score, 92) - penalty - (offTarget ? 45 : 0) + experience.adjust, experience.cap);
  const skills = matched.map((g) => g.name);
  return {
    matchScore: clamp(score),
    matchReason: `${skills.length ? `Mentions ${skills.slice(0, 3).join(", ")}, which match your profile.` : "Few direct keyword matches with your profile."}${offTarget ? " The job title points to a different specialty." : ""}${penalty ? ` Location may rule you out: ${job.location}.` : ""}${experience.note}`,
    skillsMatched: skills,
    roleType,
    companySizeTag: detectCompanySize(text),
  };
}
