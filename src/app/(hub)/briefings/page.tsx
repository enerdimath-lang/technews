import type { Metadata } from "next";
import Link from "next/link";
import { SearchBox } from "@/components/Filters";
import { NoteCard } from "@/components/NoteCard";
import { PasteBriefing } from "@/components/PasteBriefing";
import { EmptyState } from "@/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { requirePageSession } from "@/lib/api";
import { db } from "@/lib/db";
import { showParam, textParam } from "@/lib/params";
import { findUrls } from "@/lib/text";

export const metadata: Metadata = { title: "Briefings" };
const PAGE = 20;

export default async function BriefingsPage({ searchParams }: { searchParams: Promise<Record<"q" | "show", string | string[] | undefined>> }) {
  await requirePageSession();
  const params = await searchParams;
  const q = textParam(params.q);
  const show = showParam(params.show, PAGE, 400);
  const contains = { contains: q, mode: "insensitive" as const };
  const where: Prisma.BriefingNoteWhereInput = q ? { OR: [{ title: contains }, { rawContent: contains }, { tags: { has: q.toLowerCase() } }] } : {};
  const [notes, total] = await Promise.all([
    db().briefingNote.findMany({ where, orderBy: { createdAt: "desc" }, take: show }),
    db().briefingNote.count({ where }),
  ]);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Briefings</h1>
          <p className="mt-1 text-muted">Summaries, links and ideas you saved from anywhere.</p>
        </div>
        <PasteBriefing />
      </div>
      <div className="mb-5"><SearchBox placeholder="Search briefings" /></div>
      {notes.length ? (
        <div className="grid items-start gap-4 md:grid-cols-2">{notes.map((n) => <NoteCard key={n.id} note={n} links={[...new Set(findUrls(n.rawContent))].slice(0, 5)} />)}</div>
      ) : (
        <EmptyState title={q ? `Nothing matches "${q}"` : "No briefings yet"} clearHref={q ? "/briefings" : undefined}>{q ? "Try another word." : "Paste your first AI summary, or connect your phone using the steps in the README."}</EmptyState>
      )}
      {total > notes.length && <div className="mt-6 text-center"><Link href={`/briefings?${new URLSearchParams({ ...(q ? { q } : {}), show: String(show + PAGE) })}`} scroll={false} className="btn">Show more ({total - notes.length} left)</Link></div>}
    </>
  );
}
