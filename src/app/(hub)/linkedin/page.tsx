import type { Metadata } from "next";
import { FilterPills } from "@/modules/shared/components/Filters";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { CONNECTION_STATUSES, CONNECTION_STATUS_KEYS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { ConnectionCard, NewConnection } from "@/modules/linkedin/components/Connections";

export const metadata: Metadata = { title: "LinkedIn notes" };

export default async function LinkedInPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  await requirePageSession();
  const params = await searchParams;
  const status = CONNECTION_STATUS_KEYS.find((s) => s === params.status);
  const [connections, counts] = await Promise.all([
    db().linkedInConnection.findMany({ where: { status }, orderBy: { createdAt: "desc" }, take: 200 }),
    db().linkedInConnection.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const sent = count("SENT") + count("ACCEPTED") + count("REPLIED");
  const accepted = count("ACCEPTED") + count("REPLIED");
  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">LinkedIn notes</h1>
          <p className="mt-1 text-muted">A 280-character connection request for each recruiter or hiring manager, and what happened to it.</p>
        </div>
        <NewConnection />
      </div>
      <dl className="mb-6 grid grid-cols-3 gap-3">
        {[["Requests sent", sent], ["Accepted", accepted], ["Replied", count("REPLIED")]].map(([label, value]) => (
          <div key={label} className="card px-4 py-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-3xl leading-none font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mb-5"><FilterPills name="status" label="Status" options={[{ value: "", label: "All" }, ...CONNECTION_STATUS_KEYS.map((s) => ({ value: s, label: `${CONNECTION_STATUSES[s]} (${count(s)})` }))]} /></div>
      {connections.length ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">{connections.map((c) => <ConnectionCard key={`${c.id}:${c.note}`} connection={c} />)}</div>
      ) : (
        <EmptyState title={status ? `No requests marked ${CONNECTION_STATUSES[status]}` : "No connection notes yet"} clearHref={status ? "/linkedin" : undefined}>
          Press New LinkedIn connection, or use Draft LinkedIn note on any card in Opportunities.
        </EmptyState>
      )}
    </>
  );
}
