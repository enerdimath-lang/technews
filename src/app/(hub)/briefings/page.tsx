import type { Metadata } from "next";
import Link from "next/link";
import { SearchBox } from "@/modules/shared/components/Filters";
import { NoteCard } from "@/modules/news/components/NoteCard";
import { PasteBriefing } from "@/modules/news/components/PasteBriefing";
import { EmptyState } from "@/modules/shared/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { requirePageSession } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { showParam, textParam } from "@/modules/shared/params";
import { findUrls } from "@/modules/shared/text";

export const metadata: Metadata = { title: "Saved notes" };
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
          <p className="text-sm"><Link href="/" className="font-medium text-accent underline">Back to the Tech Radar</Link></p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Saved notes</h1>
          <p className="mt-1 text-muted">Summaries, links and ideas you pasted or sent from your phone.</p>
        </div>
        <PasteBriefing />
      </div>
      <div className="mb-5"><SearchBox placeholder="Search saved notes" /></div>
      {notes.length ? (
        <div className="grid items-start gap-4 md:grid-cols-2">{notes.map((n) => <NoteCard key={n.id} note={n} links={[...new Set(findUrls(n.rawContent))].slice(0, 5)} />)}</div>
      ) : (
        <EmptyState title={q ? `Nothing matches "${q}"` : "No saved notes yet"} clearHref={q ? "/briefings" : undefined}>{q ? "Try another word." : "Paste your first AI summary, or connect your phone using the steps in the README."}</EmptyState>
      )}
      {total > notes.length && <div className="mt-6 text-center"><Link href={`/briefings?${new URLSearchParams({ ...(q ? { q } : {}), show: String(show + PAGE) })}`} scroll={false} className="btn">Show more ({total - notes.length} left)</Link></div>}
    </>
  );
}
