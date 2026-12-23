import type { Metadata } from "next";
import Link from "next/link";
import { FilterPills, FilterSelect, SearchBox } from "@/components/Filters";
import { OpportunityCard } from "@/components/OpportunityCard";
import { RefreshButton } from "@/components/RefreshButton";
import { EmptyState } from "@/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { requirePageSession } from "@/lib/api";
import { COMPANY_SIZES, COMPANY_SIZE_KEYS, OPPORTUNITY_STATUSES, OPPORTUNITY_STATUS_KEYS, ROLE_TYPES, ROLE_TYPE_KEYS } from "@/lib/constants";
import { db } from "@/lib/db";
import { showParam, textParam } from "@/lib/params";

export const metadata: Metadata = { title: "Opportunities" };
const PAGE = 20;

const PLACES: Record<string, string[]> = { remote: ["remote", "anywhere"], india: ["india", "hyderabad", "bangalore", "bengaluru"], hyderabad: ["hyderabad"], global: ["global", "worldwide", "anywhere"] };

type Search = Promise<Record<"q" | "status" | "type" | "size" | "place" | "show", string | string[] | undefined>>;

export default async function OpportunitiesPage({ searchParams }: { searchParams: Search }) {
  await requirePageSession();
  const params = await searchParams;
  const q = textParam(params.q);
  const status = OPPORTUNITY_STATUS_KEYS.find((s) => s === params.status);
  const show = showParam(params.show, PAGE, 400);
  const contains = (text: string) => ({ contains: text, mode: "insensitive" as const });
  const place = textParam(params.place);
  const places = place && Object.hasOwn(PLACES, place) ? PLACES[place] : undefined;
  const type = ROLE_TYPE_KEYS.find((r) => r === params.type);
  const size = COMPANY_SIZE_KEYS.find((c) => c === params.size);
  const where: Prisma.OpportunityWhereInput = {
    status: status ?? { not: "ARCHIVED" },
    roleType: type,
    companySizeTag: size,
    AND: [
      places ? { OR: places.map((p) => ({ location: contains(p) })) } : {},
      q ? { OR: [{ title: contains(q) }, { company: contains(q) }, { description: contains(q) }] } : {},
    ],
  };
  const [jobs, total, counts] = await Promise.all([
    db().opportunity.findMany({ where, omit: { description: true }, orderBy: [{ matchScore: "desc" }, { postedAt: "desc" }, { id: "asc" }], take: show }),
    db().opportunity.count({ where }),
    db().opportunity.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const more = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string"));
  more.set("show", String(show + PAGE));

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Opportunities</h1>
          <p className="mt-1 text-muted">Best matches first. Small startups get a boost.</p>
        </div>
        <RefreshButton />
      </div>
      <div className="mb-5 grid gap-3">
        <FilterPills name="status" label="Status" options={[{ value: "", label: "Active" }, ...OPPORTUNITY_STATUS_KEYS.map((s) => ({ value: s, label: `${OPPORTUNITY_STATUSES[s]} (${count(s)})` }))]} />
        <div className="flex flex-wrap gap-2">
          <SearchBox placeholder="Search roles, companies, skills" />
          <FilterSelect name="type" label="Role type" options={[{ value: "", label: "Any type" }, ...ROLE_TYPE_KEYS.map((r) => ({ value: r, label: ROLE_TYPES[r] }))]} />
          <FilterSelect name="place" label="Location" options={[{ value: "", label: "Any location" }, { value: "remote", label: "Remote" }, { value: "hyderabad", label: "Hyderabad" }, { value: "india", label: "India" }, { value: "global", label: "Global" }]} />
          <FilterSelect name="size" label="Company size" options={[{ value: "", label: "Any size" }, ...COMPANY_SIZE_KEYS.map((c) => ({ value: c, label: COMPANY_SIZES[c] }))]} />
        </div>
      </div>
      {jobs.length ? (
        <div className="grid gap-4">{jobs.map((job) => <OpportunityCard key={job.id} job={job} />)}</div>
      ) : (
        <EmptyState title={q ? `Nothing matches "${q}"` : type ? `No ${ROLE_TYPES[type].toLowerCase()} roles match these filters` : "Nothing here yet"} clearHref={q || status || type || size || places ? "/opportunities" : undefined}>
          New roles arrive every morning. Press Refresh now to check the job boards sooner.
        </EmptyState>
      )}
      {total > jobs.length && <div className="mt-6 text-center"><Link href={`/opportunities?${more}`} scroll={false} className="btn">Show more ({total - jobs.length} left)</Link></div>}
    </>
  );
}
