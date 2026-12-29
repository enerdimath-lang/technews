import { z } from "zod";
import { askJson, batchSchema, isLlmConfigured, rowsById } from "@/integrations/llm";
import type { TrackKey } from "@/modules/outreach/constants";
import { experienceFit } from "@/modules/opportunities/experience";
import { log } from "@/modules/shared/logger";
import { MY_PROFILE, OFF_TARGET_TITLES, SKILL_GROUPS } from "@/modules/shared/profile";
import { truncate } from "@/modules/shared/text";

/**
 * Role-fit scoring for the outreach pipeline: how well a role matches the profile in
 * src/modules/shared/profile.ts, from 0 to 100, with one sentence that names the biggest
 * match and any mismatch.
 */
export type FitInput = { roleTitle: string; description: string | null; targetTrack: TrackKey };
export type Fit = { fitScore: number; fitReason: string };

/** Languages and platforms outside the profile. A listing that asks for years of one of these is a mismatch. */
const OTHER_STACK = String.raw`c\+\+|c#|\.net|java(?!script)|php|laravel|ruby on rails|ruby|rails|golang|rust|scala|kotlin|swift|ios|android|salesforce|sap|embedded|firmware`;
const YEARS_THEN_STACK = new RegExp(String.raw`(\d{1,2})\s*\+?\s*(?:years?|yrs?)[^.\n;]{0,50}?(?<![a-z0-9])(${OTHER_STACK})(?![a-z0-9])`, "i");
const STACK_THEN_YEARS = new RegExp(String.raw`(?<![a-z0-9])(${OTHER_STACK})(?![a-z0-9])[^.\n;]{0,30}?(\d{1,2})\s*\+?\s*(?:years?|yrs?)`, "i");

/** "6+ years of C++", or null when the listing asks for no years of a stack outside the profile. */
export function stackMismatch(text: string): string | null {
  const a = YEARS_THEN_STACK.exec(text);
  const b = a ? null : STACK_THEN_YEARS.exec(text);
  const [years, stack] = a ? [a[1]!, a[2]!] : b ? [b[2]!, b[1]!] : [null, null];
  return years && stack ? `${years}+ years of ${/^[a-z]/.test(stack) ? stack[0]!.toUpperCase() + stack.slice(1) : stack}` : null;
}

const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

type Assessment = Fit & { /** The highest score this role may have, whoever scores it. */ cap: number };

function assess(input: FitInput): Assessment | null {
  const title = input.roleTitle.trim();
  const description = (input.description ?? "").trim();
  if (!title && !description) return null;
  const text = `${title}\n${description}`;
  const matched = SKILL_GROUPS.filter((g) => g.pattern.test(text));
  const titleSkill = matched.some((g) => g.name !== "Full-stack" && g.pattern.test(title));
  let score = Math.min(25 + matched.reduce((sum, g) => sum + g.weight, 0) + (matched.some((g) => g.pattern.test(title)) ? 10 : 0), 95);
  let cap = 100;
  const flags: string[] = [];

  const mismatch = stackMismatch(text);
  if (mismatch) {
    score -= 35;
    cap = 45;
    flags.push(`mismatch: asks for ${mismatch}`);
  } else if (title && !titleSkill && OFF_TARGET_TITLES.test(title)) {
    score -= 40;
    cap = 45;
    flags.push("the title points to a different specialty");
  }
  // An agency is pitched for overflow work, so years of experience in a listing do not apply.
  const experience = experienceFit(title, description, input.targetTrack === "agency_whitelabel" ? "FREELANCE" : "FULL_TIME");
  score += experience.adjust;
  cap = Math.min(cap, experience.cap);
  // The stack mismatch already names the years; saying them twice helps nobody.
  if (experience.note && experience.adjust < 0 && !mismatch) flags.push(experience.note.trim().replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()));

  const skills = matched.map((g) => g.name).slice(0, 3);
  const lead = skills.length ? `Matches ${list(skills)}` : "Names few of your skills";
  return { fitScore: clamp(Math.min(score, cap)), fitReason: `${lead}${flags.length ? `; ${flags.join("; ")}` : ""}.`, cap };
}

/** The score from keywords and fixed rules alone. Null when there is neither a role title nor a description to read. */
export function keywordFit(input: FitInput): Fit | null {
  const result = assess(input);
  return result && { fitScore: result.fitScore, fitReason: result.fitReason };
}

const aiRow = z.object({ id: z.coerce.number(), fitScore: z.coerce.number().min(0).max(100), fitReason: z.string().trim().min(8).max(400) });

const FIT_PROMPT = `You score how well each role fits one candidate:
${MY_PROFILE}
Verified strengths: Forward Deployed Engineering, AI automation, full-stack Node.js / TypeScript / Next.js, SEO automation and email infrastructure.

For every input item return {"items":[{"id","fitScore","fitReason"}]}.
- fitScore 0-100: 80+ means the candidate's strengths are the main requirement; 50-79 a partial match; below 40 a different job family.
- A role that asks for years of a stack the candidate does not have (C++, Java, .NET, Go, Rust, mobile) scores at most 45.
- The candidate has about 2 years. 4 years asked: at most 55. 5 or more: at most 30.
- fitReason: exactly one sentence. Name the biggest match, then any mismatch, e.g. "Strong Node.js and LLM overlap, but it asks for 6+ years of C++."
- An item with only a company description and no role: score the kind of engineering work the company would need.`;

/**
 * Scores a batch in one AI call when a key is set; otherwise, or when the call fails, by keywords.
 * The experience and stack limits are fixed rules, applied in code whatever the model answered.
 */
export async function scoreFits(items: FitInput[]): Promise<(Fit | null)[]> {
  const basic = items.map(assess);
  if (!isLlmConfigured() || !basic.some(Boolean)) return basic.map((b) => b && { fitScore: b.fitScore, fitReason: b.fitReason });
  let rows = new Map<number, z.infer<typeof aiRow>>();
  try {
    const input = items.flatMap((item, id) => (basic[id] ? [{ id, role: item.roleTitle || null, text: truncate(item.description ?? "", 1500) }] : []));
    rows = rowsById((await askJson(FIT_PROMPT, { items: input }, batchSchema)).items, aiRow);
  } catch (error) {
    log.warn("outreach.ai_fit_failed_using_keywords", { error: (error as Error).message });
  }
  return basic.map((b, id) => {
    if (!b) return null;
    const row = rows.get(id);
    // A model score above a fixed limit is replaced by the rule's own score and reason, which names the blocker.
    if (!row || row.fitScore > b.cap) return { fitScore: b.fitScore, fitReason: b.fitReason };
    return { fitScore: clamp(row.fitScore), fitReason: truncate(row.fitReason.replace(/\s+/g, " "), 240) };
  });
}
