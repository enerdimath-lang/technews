import { log } from "@/modules/shared/logger";
import type { RawJob } from "@/integrations/jobFeeds";

/**
 * The Job Finder is the companion service in services/job-finder: the email
 * infrastructure job search with company portals, resume tailoring, browser
 * auto-fill and the outbound email system. It runs as its own process because
 * those features need a machine that stays on. This file is the only place the
 * Command Center talks to it.
 */
const DEFAULT_URL = "http://127.0.0.1:3100";

export const finderUrl = () => (process.env.JOB_FINDER_URL?.trim() || DEFAULT_URL).replace(/\/+$/, "");

/** The address your browser should open. Usually the same; different when the app reaches the service over a private network. */
export const finderPublicUrl = () => (process.env.JOB_FINDER_PUBLIC_URL?.trim() || finderUrl().replace("127.0.0.1", "localhost")).replace(/\/+$/, "");

async function call<T>(path: string, timeoutMs: number): Promise<T> {
  const password = process.env.JOB_FINDER_PASSWORD;
  const response = await fetch(`${finderUrl()}${path}`, {
    signal: AbortSignal.timeout(timeoutMs), cache: "no-store",
    // The service uses one shared password with any user name.
    headers: password ? { authorization: `Basic ${Buffer.from(`command-center:${password}`).toString("base64")}` } : {},
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export type FinderJob = {
  id: number | string; title: string; company: string; location: string; url: string; source: string; jobType: string;
  score: number; badge: string; reason: string; roleFamily: string; postedAt: string | null; description: string;
};

type QueueRow = {
  id: number | string; job_title?: string; company_name?: string; location?: string; apply_link?: string; source?: string; job_type?: string;
  match_score?: number; match_badge?: string; match_reason?: string; role_family?: string; posted_date?: string | null; description?: string;
};

const toJob = (row: QueueRow): FinderJob => ({
  id: row.id, title: row.job_title ?? "", company: row.company_name || "Unknown company", location: row.location || "See listing", url: row.apply_link ?? "",
  source: row.source ?? "Job Finder", jobType: row.job_type || "Full-time", score: Math.round(row.match_score ?? 0), badge: row.match_badge ?? "",
  reason: row.match_reason ?? "", roleFamily: row.role_family ?? "", postedAt: row.posted_date ?? null, description: row.description ?? "",
});

/** True when the service answers and its database is reachable. Quick, so a page never waits on a service that is off. */
export async function finderIsUp() {
  try {
    return (await call<{ status?: string }>("/health", 2500)).status === "ok";
  } catch {
    return false;
  }
}

/** The day's short list: the best still-unapplied jobs by the finder's six-signal score. */
export async function finderQueue(limit = 15): Promise<FinderJob[]> {
  const data = await call<{ jobs?: QueueRow[] }>(`/api/jobs/daily-queue?limit=${limit}`, 25_000);
  return (data.jobs ?? []).map(toJob).filter((job) => job.title && /^https?:\/\//i.test(job.url));
}

export type FinderStats = { companies: number; enabledCompanies: number; categories: number };

export async function finderStats(): Promise<FinderStats | null> {
  try {
    const { stats } = await call<{ stats?: { total?: number; enabled?: number; byCategory?: Record<string, number> } }>("/api/companies/stats", 6000);
    return stats ? { companies: stats.total ?? 0, enabledCompanies: stats.enabled ?? 0, categories: Object.keys(stats.byCategory ?? {}).length } : null;
  } catch {
    return null;
  }
}

/**
 * The finder's short list as a source for the daily sync, so its best matches
 * also appear on the Opportunities tab with pitches and follow-up reminders.
 * When the service is off this returns nothing instead of failing the sync.
 */
export async function jobFinderFeed(): Promise<RawJob[]> {
  if (!(await finderIsUp())) return [];
  try {
    return (await finderQueue(15)).map((job) => ({
      title: job.title, company: job.company, location: job.location, url: job.url, source: "Job Finder",
      description: `${job.jobType}\n${job.description}`.slice(0, 5000), salaryOrRate: null,
      postedAt: job.postedAt && !Number.isNaN(Date.parse(job.postedAt)) ? new Date(job.postedAt) : new Date(),
    }));
  } catch (error) {
    log.warn("finder.queue_unavailable", { error: (error as Error).message });
    return [];
  }
}
