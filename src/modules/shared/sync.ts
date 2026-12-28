import { SAMPLE_SOURCE } from "@/modules/shared/constants";
import { TARGET_SOURCE } from "@/integrations/target-startups";
import { db } from "@/modules/shared/db";
import { log, redact } from "@/modules/shared/logger";
import { claimRun, finishRun } from "@/modules/shared/runLock";
import { ingestJobs } from "@/modules/opportunities/ingestor";
import { ingestNews } from "@/modules/news/ingestor";
import type { IngestResult } from "@/modules/shared/run";

export type JobSummary = { jobType: string; status: "SUCCESS" | "PARTIAL" | "FAILED" | "SKIPPED"; itemsFetched: number; itemsSaved: number; errorMessage: string | null };

async function runJob(jobType: string, ingest: () => Promise<IngestResult>): Promise<JobSummary> {
  const startedAt = Date.now();
  const run = await claimRun(jobType);
  if (!run) return { jobType, status: "SKIPPED", itemsFetched: 0, itemsSaved: 0, errorMessage: "Already running." };

  let summary: JobSummary;
  try {
    const { fetched, saved, errors, allSourcesFailed } = await ingest();
    summary = {
      jobType, itemsFetched: fetched, itemsSaved: saved,
      status: allSourcesFailed ? "FAILED" : errors.length ? "PARTIAL" : "SUCCESS",
      // These messages come from other servers and are shown on the Tech Radar page.
      errorMessage: errors.length ? redact([...new Set(errors)].join("; ")).slice(0, 1000) : null,
    };
  } catch (error) {
    log.error("sync.job_crashed", { jobType, error });
    summary = { jobType, status: "FAILED", itemsFetched: 0, itemsSaved: 0, errorMessage: redact((error as Error).message).slice(0, 1000) };
  }
  log[summary.status === "FAILED" ? "error" : summary.status === "PARTIAL" ? "warn" : "info"]("sync.job_finished", { ...summary, ms: Date.now() - startedAt });
  const { jobType: _type, status, ...counts } = summary;
  await finishRun(run.id, { ...counts, status: status as "SUCCESS" | "PARTIAL" | "FAILED" });
  return summary;
}

const DAY = 86_400_000;

/**
 * Keeps the database small enough for a free PostgreSQL plan. Only rows you never
 * acted on are removed: listings still marked New, and stories you did not save.
 * RETENTION_DAYS=0 turns this off.
 */
export async function pruneOldRows(now = Date.now()) {
  const days = Number(process.env.RETENTION_DAYS ?? 180);
  if (!Number.isFinite(days) || days <= 0) return null;
  const before = new Date(now - Math.max(days, 45) * DAY);
  const [news, opportunities, runs] = await Promise.all([
    db().newsItem.deleteMany({ where: { createdAt: { lt: before }, isBookmarked: false } }),
    // The target-company directory is curated, not fetched, so it does not age out.
    db().opportunity.deleteMany({ where: { createdAt: { lt: before }, status: "NEW", source: { not: TARGET_SOURCE } } }),
    db().cronRunLog.deleteMany({ where: { ranAt: { lt: before } } }),
  ]);
  const removed = { news: news.count, opportunities: opportunities.count, runs: runs.count };
  if (removed.news || removed.opportunities || removed.runs) log.info("sync.pruned", { olderThanDays: Math.max(days, 45), ...removed });
  return removed;
}

export async function runDailySync() {
  const [news, jobs] = await Promise.all([runJob("NEWS", ingestNews), runJob("JOBS", ingestJobs)]);
  // Demo rows have done their job once real ones exist.
  if (news.itemsSaved > 0) await db().newsItem.deleteMany({ where: { source: SAMPLE_SOURCE, isBookmarked: false } });
  if (jobs.itemsSaved > 0) await db().opportunity.deleteMany({ where: { source: SAMPLE_SOURCE, status: "NEW" } });
  await pruneOldRows().catch((error) => log.warn("sync.prune_failed", { error }));
  return [news, jobs];
}
