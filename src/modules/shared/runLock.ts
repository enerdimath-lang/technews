import { db } from "@/modules/shared/db";

/** A route may run for five minutes, so a RUNNING row older than this belongs to a run that died. */
const STALE_MS = 6 * 60_000;

/**
 * Claims the right to run a scheduled job, or returns null when it should not run.
 * The check and the insert happen under one PostgreSQL advisory lock, so two
 * containers, or Vercel Cron and the local worker, can never both start it.
 * With `notAgainSince`, a job that already succeeded after that moment is skipped,
 * which makes a retried cron call harmless.
 */
export async function claimRun(jobType: string, notAgainSince?: Date) {
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`run:${jobType}`}))`;
    // A crashed run would otherwise stay RUNNING forever and hide the failure.
    await tx.cronRunLog.updateMany({
      where: { jobType, status: "RUNNING", ranAt: { lt: new Date(Date.now() - STALE_MS) } },
      data: { status: "FAILED", errorMessage: "The run stopped before it finished." },
    });
    if (await tx.cronRunLog.findFirst({ where: { jobType, status: "RUNNING" } })) return null;
    if (notAgainSince && (await tx.cronRunLog.findFirst({ where: { jobType, status: "SUCCESS", ranAt: { gte: notAgainSince } } }))) return null;
    return tx.cronRunLog.create({ data: { jobType, status: "RUNNING" } });
  });
}

type Outcome = { status: "SUCCESS" | "PARTIAL" | "FAILED"; itemsFetched?: number; itemsSaved?: number; errorMessage?: string | null };

export const finishRun = (id: string, outcome: Outcome) => db().cronRunLog.update({ where: { id }, data: outcome });
