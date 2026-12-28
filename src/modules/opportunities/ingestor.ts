import { db } from "@/modules/shared/db";
import { ROLE_TYPE_KEYS, SAMPLE_SOURCE } from "@/modules/shared/constants";
import { jobSources, type RawJob } from "@/integrations/jobFeeds";
import { experienceFit } from "@/modules/opportunities/experience";
import { basicJobScore, boostForSize, detectRoleType } from "@/modules/opportunities/heuristics";
import { TARGET_SOURCE } from "@/integrations/target-startups";
import { scoreJobs } from "@/modules/opportunities/llm";
import { inBatches, type IngestResult } from "@/modules/shared/run";


const DAY = 86_400_000;
const MAX_AGE_DAYS = 35;
const MAX_NEW_PER_RUN = 50;
const MIN_BASIC_SCORE = 30;
/** Places kept for each of freelance, contract and part-time, so full-time roles cannot crowd them out. */
const RESERVED_PER_TYPE = 8;

/** Keeps the best keyword matches of every role type, and one listing per company and role. */
export function shortlistJobs(jobs: RawJob[], seenUrls: Set<string>, limit = MAX_NEW_PER_RUN) {
  const seen = new Set<string>();
  const ranked = jobs
    .filter((job) => !seenUrls.has(job.url))
    .map((job) => {
      const basic = basicJobScore(job);
      return { job, roleType: basic.roleType, rank: boostForSize(basic.matchScore, basic.companySizeTag), tooSenior: experienceFit(job.title, job.description, basic.roleType).exclude };
    })
    // A listing that states 5 or more years is not saved at all. Freelance leads are never excluded for this.
    .filter(({ rank, tooSenior }) => rank >= MIN_BASIC_SCORE && !tooSenior)
    .sort((a, b) => b.rank - a.rank)
    .filter(({ job }) => {
      const key = `${job.company}|${job.title}`.toLowerCase();
      return !seen.has(key) && seen.add(key);
    });
  const reserved = new Set(ROLE_TYPE_KEYS.filter((t) => t !== "FULL_TIME").flatMap((t) => ranked.filter((r) => r.roleType === t).slice(0, RESERVED_PER_TYPE)));
  return [...reserved, ...ranked.filter((r) => !reserved.has(r))].slice(0, limit).map(({ job }) => job);
}

export async function ingestJobs(): Promise<IngestResult> {
  const errors: string[] = [];
  const sources = jobSources();
  const names = Object.keys(sources);
  const settled = await Promise.allSettled(Object.values(sources).map((load) => load()));
  const jobs = settled.flatMap((r, i) => {
    if (r.status === "fulfilled") return r.value;
    errors.push(`${names[i]}: ${(r.reason as Error).message}`);
    return [];
  });
  const allSourcesFailed = errors.length === names.length;

  const oldest = Date.now() - MAX_AGE_DAYS * DAY;
  const recent = jobs.filter((j) => j.postedAt.getTime() >= oldest);
  const known = await db().opportunity.findMany({ where: { url: { in: recent.map((j) => j.url) } }, select: { url: true } });
  const shortlist = shortlistJobs(recent, new Set(known.map((k) => k.url!)));

  const saved = await inBatches(shortlist, 5, 4, async (batch) => {
    const { results, error } = await scoreJobs(batch);
    if (error) errors.push(`AI: ${error}`);
    const { count } = await db().opportunity.createMany({
      data: batch.map((job, i) => ({ ...job, ...results[i]!, salaryOrRate: results[i]!.salaryOrRate ?? job.salaryOrRate })),
      skipDuplicates: true,
    });
    return count;
  });

  await rescoreBasicJobs(errors);
  await capOverExperienced();
  return { fetched: jobs.length, saved: saved.reduce((a, b) => a + b, 0), errors, allSourcesFailed };
}

/** Rescores untouched listings that were saved without AI, for example before a key was added. */
async function rescoreBasicJobs(errors: string[]) {
  if (!process.env.LLM_API_KEY) return reclassifyBasicJobs();
  if (errors.some((e) => e.startsWith("AI:"))) return;
  const rows = await db().opportunity.findMany({ where: { aiProcessed: false, status: "NEW" }, orderBy: { matchScore: "desc" }, take: 20 });
  await inBatches(rows, 5, 4, async (batch) => {
    const { results, error } = await scoreJobs(batch);
    if (error) errors.push(`AI: ${error}`);
    await Promise.all(
      batch.flatMap((row, i) => {
        const result = results[i]!;
        return result.aiProcessed ? [db().opportunity.updateMany({ where: { id: row.id }, data: { ...result, salaryOrRate: result.salaryOrRate ?? row.salaryOrRate } })] : [];
      }),
    );
  });
}

/** Untouched listings saved before the experience rule existed are moved down to where the rule puts them. Nothing is deleted. */
export async function capOverExperienced() {
  const rows = await db().opportunity.findMany({ where: { status: "NEW", source: { notIn: [SAMPLE_SOURCE, TARGET_SOURCE] }, roleType: { not: "FREELANCE" }, matchScore: { gt: 30 } }, orderBy: { matchScore: "desc" }, take: 1000, select: { id: true, title: true, description: true, roleType: true, matchScore: true, matchReason: true } });
  const over = rows.flatMap((row) => {
    const fit = experienceFit(row.title, row.description, row.roleType);
    return row.matchScore > fit.cap ? [{ id: row.id, matchScore: fit.cap, matchReason: `${row.matchReason}${row.matchReason.includes(fit.note.trim()) ? "" : fit.note}`.slice(0, 400) }] : [];
  });
  await inBatches(over, 1, 4, async ([row]) => db().opportunity.updateMany({ where: { id: row!.id }, data: { matchScore: row!.matchScore, matchReason: row!.matchReason } }));
  return over.length;
}

/** Keeps the role type of untouched listings in line with the current keyword rules. */
async function reclassifyBasicJobs() {
  const rows = await db().opportunity.findMany({ where: { aiProcessed: false, status: "NEW", source: { not: SAMPLE_SOURCE } }, select: { id: true, title: true, description: true, roleType: true } });
  const changed = rows.map((r) => ({ id: r.id, was: r.roleType, roleType: detectRoleType(r.title, r.description) })).filter((r) => r.roleType !== r.was);
  await inBatches(changed, 1, 4, async ([row]) => db().opportunity.updateMany({ where: { id: row!.id }, data: { roleType: row!.roleType } }));
}
