import type { Metadata } from "next";
import Link from "next/link";
import { FilterPills, FilterSelect, SearchBox } from "@/modules/shared/components/Filters";
import { RefreshButton } from "@/modules/shared/components/RefreshButton";
import { EmptyState } from "@/modules/shared/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { requirePageSession } from "@/modules/shared/api";
import { COMPANY_SIZES, COMPANY_SIZE_KEYS, OPPORTUNITY_STATUSES, OPPORTUNITY_STATUS_KEYS, ROLE_TYPES, ROLE_TYPE_KEYS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { showParam, textParam } from "@/modules/shared/params";
import { WeeklyScoreboard } from "@/modules/growth/components/WeeklyScoreboard";
import { weeklyScore } from "@/modules/growth/scoreboard";
import { AddLead } from "@/modules/opportunities/components/AddLead";
import { OpportunityCard } from "@/modules/opportunities/components/OpportunityCard";
import { followUpCutoff, isFollowUpDue } from "@/modules/opportunities/followup";
import { TARGET_SOURCE, TARGET_TRACK_KEYS, TARGET_TRACKS, targetIds } from "@/integrations/target-startups";

export const metadata: Metadata = { title: "Opportunities" };
export const maxDuration = 60;
const PAGE = 20;

const PLACES: Record<string, string[]> = { remote: ["remote", "anywhere"], india: ["india", "hyderabad", "bangalore", "bengaluru"], hyderabad: ["hyderabad"], global: ["global", "worldwide", "anywhere"] };

/** One-tap searches for the five kinds of work you want. Each is matched against the title, company and description. */
const FOCUS = [
  { value: "", label: "All focus areas" },
  { value: "forward deployed", label: "FDE" },
  { value: "automation", label: "AI Automation" },
  { value: "typescript", label: "Node / TypeScript" },
  { value: "email", label: "Email Infrastructure" },
  { value: "seo", label: "SEO Automation" },
];

type Search = Promise<Record<"q" | "status" | "type" | "size" | "place" | "show" | "targets", string | string[] | undefined>>;

export default async function OpportunitiesPage({ searchParams }: { searchParams: Search }) {
  await requirePageSession();
  const params = await searchParams;
  const q = textParam(params.q);
  const dueOnly = params.status === "due";
  const status = OPPORTUNITY_STATUS_KEYS.find((s) => s === params.status);
  const contains = (text: string) => ({ contains: text, mode: "insensitive" as const });
  const place = textParam(params.place);
  const places = place && Object.hasOwn(PLACES, place) ? PLACES[place] : undefined;
  const type = ROLE_TYPE_KEYS.find((r) => r === params.type);
  const size = COMPANY_SIZE_KEYS.find((c) => c === params.size);
  // The target-company directory: "all" or one track. Without it, the page shows live listings.
  const targetTrack = TARGET_TRACK_KEYS.find((t) => t === params.targets);
  const directory = params.targets === "all" || Boolean(targetTrack);
  // The whole directory fits on one page.
  const show = showParam(params.show, directory ? 100 : PAGE, 400);
  // A target company joins the normal lists once you act on it (save, apply, follow up).
  const untouchedTarget: Prisma.OpportunityWhereInput = { source: TARGET_SOURCE, status: "NEW" };
  const dueWhere: Prisma.OpportunityWhereInput = { status: "APPLIED", appliedAt: { lte: followUpCutoff() } };
  const where: Prisma.OpportunityWhereInput = {
    ...(dueOnly ? dueWhere : { status: status ?? { not: "ARCHIVED" } }),
    roleType: type,
    companySizeTag: size,
    AND: [
      places ? { OR: places.map((p) => ({ location: contains(p) })) } : {},
      q ? { OR: [{ title: contains(q) }, { company: contains(q) }, { description: contains(q) }] } : {},
      directory ? { source: TARGET_SOURCE, id: { in: targetIds(targetTrack) } } : { NOT: untouchedTarget },
    ],
  };
  const filtered = Boolean(q || params.status || type || size || places || directory);
  const [jobs, total, counts, dueJobs, score, targetRows] = await Promise.all([
    db().opportunity.findMany({ where, omit: { description: true }, orderBy: dueOnly ? [{ appliedAt: "asc" }] : [{ matchScore: "desc" }, { postedAt: "desc" }, { id: "asc" }], take: show }),
    db().opportunity.count({ where }),
    db().opportunity.groupBy({ by: ["status"], where: { NOT: untouchedTarget }, _count: true }),
    db().opportunity.findMany({ where: dueWhere, omit: { description: true }, orderBy: { appliedAt: "asc" }, take: 50 }),
    weeklyScore(),
    db().opportunity.findMany({ where: { source: TARGET_SOURCE, status: { not: "ARCHIVED" } }, select: { id: true } }),
  ]);
  const targetCount = (track?: (typeof TARGET_TRACK_KEYS)[number]) => { const ids = new Set(targetIds(track)); return targetRows.filter((r) => ids.has(r.id)).length; };
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const more = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string"));
  more.set("show", String(show + PAGE));
  // On the unfiltered view the due ones sit in their own section at the top, so they are not repeated below.
  const pinned = filtered ? [] : dueJobs;
  const rest = filtered ? jobs : jobs.filter((job) => !isFollowUpDue(job));

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Opportunity hub</h1>
          <p className="mt-1 text-muted">Jobs, contracts and freelance leads, scored 0 to 100 against your stack. Best fit first.</p>
        </div>
        <div className="flex flex-wrap items-start gap-2"><Link href="/linkedin" className="btn">LinkedIn notes</Link><AddLead /><RefreshButton /></div>
      </div>

      <WeeklyScoreboard score={score} />

      <div className="mb-5 grid gap-3">
        <FilterPills name="status" label="Status" options={[
          { value: "", label: "Active" },
          ...(dueJobs.length ? [{ value: "due", label: `Follow up today (${dueJobs.length})` }] : []),
          ...OPPORTUNITY_STATUS_KEYS.map((s) => ({ value: s, label: `${OPPORTUNITY_STATUSES[s]} (${count(s)})` })),
        ]} />
        <FilterPills name="q" label="Focus area" options={FOCUS} />
        <FilterPills name="targets" label="Target companies" options={[
          { value: "", label: "Live listings" },
          { value: "all", label: `All target companies (${targetCount()})` },
          ...TARGET_TRACK_KEYS.map((t) => ({ value: t, label: `${TARGET_TRACKS[t].pill} (${targetCount(t)})` })),
        ]} />
        <div className="flex flex-wrap gap-2">
          <SearchBox placeholder="Filter by keyword: KumoMTA, n8n, Shopify…" />
          <FilterSelect name="type" label="Role type" options={[{ value: "", label: "Any type" }, ...ROLE_TYPE_KEYS.map((r) => ({ value: r, label: ROLE_TYPES[r] }))]} />
          <FilterSelect name="place" label="Location" options={[{ value: "", label: "Any location" }, { value: "remote", label: "Remote" }, { value: "hyderabad", label: "Hyderabad" }, { value: "india", label: "India" }, { value: "global", label: "Global" }]} />
          <FilterSelect name="size" label="Company size" options={[{ value: "", label: "Any size" }, ...COMPANY_SIZE_KEYS.map((c) => ({ value: c, label: COMPANY_SIZES[c] }))]} />
        </div>
      </div>

      {pinned.length > 0 && (
        <section aria-labelledby="due" className="mb-8">
          <h2 id="due" className="mb-1 text-lg font-bold">Follow up today</h2>
          <p className="mb-3 text-sm text-muted">Sent three or more days ago with no update. One short message is enough.</p>
          <div className="grid gap-4">{pinned.map((job) => <OpportunityCard key={job.id} job={job} due />)}</div>
        </section>
      )}

      {rest.length ? (
        <div className="grid gap-4">{rest.map((job) => <OpportunityCard key={job.id} job={job} due={isFollowUpDue(job)} />)}</div>
      ) : pinned.length === 0 && (
        <EmptyState title={dueOnly ? "No follow-ups are due" : directory && !q ? "No target companies match these filters" : q ? `Nothing matches "${q}"` : type ? `No ${ROLE_TYPES[type].toLowerCase()} roles match these filters` : "Nothing here yet"} clearHref={filtered ? "/opportunities" : undefined}>
          {dueOnly ? "Anything you mark Applied shows up here after three days." : "New roles arrive every morning. Press Refresh now to check the job boards sooner."}
        </EmptyState>
      )}
      {total > jobs.length && <div className="mt-6 text-center"><Link href={`/opportunities?${more}`} scroll={false} className="btn">Show more ({total - jobs.length} left)</Link></div>}
    </>
  );
}
