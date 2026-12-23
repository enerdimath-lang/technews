import { SAMPLE_SOURCE } from "@/lib/constants";
import { db } from "@/lib/db";
import { ingestJobs } from "@/lib/ingestors/jobsIngestor";
import { ingestNews } from "@/lib/ingestors/newsIngestor";
import type { IngestResult } from "@/lib/ingestors/run";

export type JobSummary = { jobType: string; status: "SUCCESS" | "PARTIAL" | "FAILED" | "SKIPPED"; itemsFetched: number; itemsSaved: number; errorMessage: string | null };

async function runJob(jobType: string, ingest: () => Promise<IngestResult>): Promise<JobSummary> {
  // The route limit is 5 minutes, so an older RUNNING row belongs to a run that died.
  const active = await db().cronRunLog.findFirst({ where: { jobType, status: "RUNNING", ranAt: { gte: new Date(Date.now() - 6 * 60_000) } } });
  if (active) return { jobType, status: "SKIPPED", itemsFetched: 0, itemsSaved: 0, errorMessage: "Already running." };

  const log = await db().cronRunLog.create({ data: { jobType, status: "RUNNING" } });
  let summary: JobSummary;
  try {
    const { fetched, saved, errors, allSourcesFailed } = await ingest();
    summary = {
      jobType, itemsFetched: fetched, itemsSaved: saved,
      status: allSourcesFailed ? "FAILED" : errors.length ? "PARTIAL" : "SUCCESS",
      errorMessage: errors.length ? [...new Set(errors)].join("; ").slice(0, 1000) : null,
    };
  } catch (error) {
    console.error(`${jobType} sync failed`, error);
    summary = { jobType, status: "FAILED", itemsFetched: 0, itemsSaved: 0, errorMessage: (error as Error).message.slice(0, 1000) };
  }
  const { jobType: _type, status, ...counts } = summary;
  await db().cronRunLog.update({ where: { id: log.id }, data: { ...counts, status: status as "SUCCESS" | "PARTIAL" | "FAILED" } });
  return summary;
}

export async function runDailySync() {
  const [news, jobs] = await Promise.all([runJob("NEWS", ingestNews), runJob("JOBS", ingestJobs)]);
  // Demo rows have done their job once real ones exist.
  if (news.itemsSaved > 0) await db().newsItem.deleteMany({ where: { source: SAMPLE_SOURCE, isBookmarked: false } });
  if (jobs.itemsSaved > 0) await db().opportunity.deleteMany({ where: { source: SAMPLE_SOURCE, status: "NEW" } });
  return [news, jobs];
}
