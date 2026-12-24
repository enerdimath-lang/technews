import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { finderIsUp, finderPublicUrl, finderQueue, finderStats, type FinderJob } from "@/integrations/jobFinder";
import { TrackButton } from "@/modules/finder/components/TrackButton";

export const metadata: Metadata = { title: "Job Finder" };
export const maxDuration = 60;

/** Every screen of the Job Finder service, so nothing it does is more than one click away. */
const SCREENS = [
  { group: "Today", items: [
    { path: "/os/", label: "Today and outreach", blurb: "The daily plan, company discovery, pitch drafts, the paced email queue, replies and the 30-day learning plan." },
    { path: "/queue.html", label: "Daily apply queue", blurb: "The 5 to 15 best unapplied jobs, ranked on six signals." },
    { path: "/jobs.html", label: "All jobs", blurb: "Every match with its score breakdown, missing skills and Excel export." },
  ] },
  { group: "Applying", items: [
    { path: "/applications.html", label: "Applications", blurb: "The full lifecycle from Saved to Offer, with notes, browser auto-fill and tailored resume versions." },
    { path: "/referral.html", label: "Referral jobs", blurb: "Roles at companies where you could ask for a referral." },
    { path: "/profile.html", label: "Profile and resume", blurb: "Upload and parse your resume, and edit the profile used for scoring and auto-fill." },
  ] },
  { group: "Companies", items: [
    { path: "/companies.html", label: "Tracked companies", blurb: "Career pages polled through nine applicant-tracking systems." },
    { path: "/directory.html", label: "Company directory", blurb: "240+ email, deliverability and marketing-automation companies by category and priority." },
    { path: "/roles.html", label: "Role families", blurb: "Which job titles count as a match, and how much each weighs." },
    { path: "/hunt.html", label: "Company hunt", blurb: "Find new companies to add to the directory." },
    { path: "/insights.html", label: "Insights", blurb: "Which skills and sources your matches come from." },
  ] },
] as const;

export default async function FinderPage() {
  await requirePageSession();
  const up = await finderIsUp();
  const url = finderPublicUrl();
  let queue: FinderJob[] = [];
  let queueError = false;
  const [stats] = await Promise.all([
    up ? finderStats() : null,
    up ? finderQueue(12).then((jobs) => { queue = jobs; }, (error) => { queueError = true; log.warn("finder.queue_failed", { error: (error as Error).message }); }) : null,
  ]);
  const tracked = new Set((await db().opportunity.findMany({ where: { url: { in: queue.map((j) => j.url) } }, select: { url: true } })).map((o) => o.url));

  return (
    <>
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Job Finder</h1>
        <p className="mt-1 text-muted">The deep job search for email infrastructure and backend roles: company portals, resume tailoring, browser auto-fill and outbound email.</p>
      </div>

      <section aria-label="Service status" className={`card mb-6 flex flex-wrap items-center justify-between gap-4 p-5 ${up ? "" : "border-amber"}`}>
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-bold"><span aria-hidden className={`size-2.5 rounded-full ${up ? "bg-accent" : "bg-amber"}`} />{up ? "The Job Finder is running" : "The Job Finder is not running"}</p>
          {up ? (
            <p className="mt-1 text-sm text-muted">{stats ? `${stats.companies} companies in ${stats.categories} categories, ${stats.enabledCompanies} polled for jobs. ` : ""}Its best matches are also added to Opportunities at every sync.</p>
          ) : (
            <p className="mt-1 text-sm text-muted">It is a separate program in this project, because sending email and filling forms need a computer that stays on. Start both together with <code className="rounded bg-sunken px-1.5 py-0.5">npm run dev:all</code>, or only this one with <code className="rounded bg-sunken px-1.5 py-0.5">npm run finder</code>. Everything else in the Command Center works without it.</p>
          )}
        </div>
        {up && <a href={`${url}/os/`} target="_blank" rel="noopener noreferrer" className="btn btn-primary">Open the Job Finder<ExternalLink size={14} aria-label="(opens in a new tab)" /></a>}
      </section>

      {up && (
        <section aria-labelledby="queue" className="mb-10">
          <h2 id="queue" className="text-xl font-bold">Today&apos;s apply queue</h2>
          <p className="mt-0.5 mb-3 text-sm text-muted">The best jobs you have not applied to yet. Track one to get a pitch, a LinkedIn note and a follow-up reminder for it.</p>
          {queue.length ? (
            <ul className="grid gap-3">
              {queue.map((job) => (
                <li key={job.id} className="card flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
                  <div className="w-14 shrink-0 text-center">
                    <p className={`text-2xl leading-none font-bold tabular-nums ${job.score >= 90 ? "text-accent" : ""}`}>{job.score}</p>
                    <p className="mt-1 text-xs text-muted">score</p>
                  </div>
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-bold break-words"><a href={job.url} target="_blank" rel="noopener" className="hover:underline">{job.title}<ExternalLink size={13} className="ml-1.5 inline text-muted" aria-label="(opens in a new tab)" /></a></p>
                    <p className="text-sm text-muted">{job.company}, {job.location}, via {job.source}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {job.badge && <span className={`chip ${job.score >= 90 ? "bg-accent text-on-accent" : ""}`}>{job.badge}</span>}
                      {job.roleFamily && <span className="chip">{job.roleFamily}</span>}
                    </div>
                  </div>
                  <TrackButton job={job} tracked={tracked.has(job.url)} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={queueError ? "The queue could not be loaded" : "The queue is empty"}>{queueError ? "The service is up but did not answer in time. Open it directly, or try again in a minute." : "Open the Job Finder and fetch new jobs."}</EmptyState>
          )}
        </section>
      )}

      {SCREENS.map(({ group, items }) => (
        <section key={group} className="mb-8">
          <h2 className="mb-3 text-xl font-bold">{group}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => up ? (
              <a key={item.path} href={`${url}${item.path}`} target="_blank" rel="noopener noreferrer" className="card block p-4 transition-colors hover:border-accent">
                <span className="flex items-center justify-between gap-2 font-bold">{item.label}<ExternalLink size={14} className="shrink-0 text-muted" aria-label="(opens in a new tab)" /></span>
                <span className="mt-1 block text-sm leading-relaxed text-muted">{item.blurb}</span>
              </a>
            ) : (
              <div key={item.path} className="card p-4 opacity-70">
                <span className="font-bold">{item.label}</span>
                <span className="mt-1 block text-sm leading-relaxed text-muted">{item.blurb}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
