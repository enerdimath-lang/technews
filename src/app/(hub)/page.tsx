import { Inbox } from "lucide-react";
import Link from "next/link";
import { AudioPlayer } from "@/modules/news/components/AudioPlayer";
import { FilterPills, SearchBox } from "@/modules/shared/components/Filters";
import { NewsCard } from "@/modules/news/components/NewsCard";
import { RefreshButton } from "@/modules/shared/components/RefreshButton";
import { ToolsSpotlight, type Tool } from "@/modules/news/components/ToolsSpotlight";
import { EmptyState } from "@/modules/shared/components/ui";
import type { Prisma } from "@/generated/prisma/client";
import { requirePageSession } from "@/modules/shared/api";
import { CATEGORIES, CATEGORY_KEYS, SAMPLE_SOURCE, type CategoryKey } from "@/modules/shared/constants";
import { formatDateTime } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { isLlmConfigured } from "@/modules/shared/llm";
import { basicTalkingPoint } from "@/modules/news/heuristics";
import { showParam, textParam } from "@/modules/shared/params";

export const maxDuration = 60;
const PAGE = 24;

type Search = Promise<Record<"q" | "category" | "view" | "show", string | string[] | undefined>>;

export default async function RadarPage({ searchParams }: { searchParams: Search }) {
  await requirePageSession();
  const params = await searchParams;
  const q = textParam(params.q);
  const view = textParam(params.view);
  const category = CATEGORY_KEYS.find((c) => c === params.category);
  const show = showParam(params.show, PAGE, 480);
  const savedNotes = db().briefingNote.count();
  const contains = { contains: q, mode: "insensitive" as const };
  const where: Prisma.NewsItemWhereInput = {
    category,
    ...(view === "saved" ? { isBookmarked: true } : view === "all" || q ? {} : { isRead: false }),
    ...(q ? { OR: [{ plainTitle: contains }, { title: contains }, { source: contains }, { actionableTip: contains }, { talkingPoint: contains }, { toolTags: { has: q } }] } : {}),
  };

  const [items, total, recent, lastRun, sampleCount] = await Promise.all([
    db().newsItem.findMany({ where, orderBy: [{ publishedAt: "desc" }, { id: "asc" }], take: show }),
    db().newsItem.count({ where }),
    db().newsItem.findMany({ orderBy: { publishedAt: "desc" }, take: 40 }),
    db().cronRunLog.findFirst({ where: { jobType: "NEWS", status: { not: "RUNNING" } }, orderBy: { ranAt: "desc" } }),
    db().newsItem.count({ where: { source: SAMPLE_SOURCE } }),
  ]);

  const tools = spotlight(recent);
  const more = new URLSearchParams(Object.entries({ q, category, view }).filter((e): e is [string, string] => Boolean(e[1])));
  more.set("show", String(show + PAGE));

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Morning tech radar</h1>
          <p className="mt-1 text-muted">
            A five-minute brief in simple English.{" "}
            {lastRun ? `Last updated ${formatDateTime(lastRun.ranAt)} IST.` : "Not updated yet."}
            {lastRun?.status === "FAILED" && " The last update failed."}
          </p>
          {lastRun?.errorMessage && (
            <details className="mt-1 max-w-xl text-sm text-muted">
              <summary>Some sources had problems</summary>
              <p className="mt-1 break-words">{lastRun.errorMessage}</p>
            </details>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link href="/briefings" className="btn"><Inbox size={16} />Saved notes ({await savedNotes})</Link>
          <RefreshButton />
        </div>
      </div>

      {sampleCount > 0 && <p className="mb-4 rounded-lg bg-sunken px-4 py-3 text-sm">You are looking at sample entries. Press <strong>Refresh now</strong> to load real stories.</p>}
      {!isLlmConfigured() && <p className="mb-4 rounded-lg bg-sunken px-4 py-3 text-sm">AI summaries are off, so cards show the source&apos;s own text. Add <code>LLM_API_KEY</code> to turn them on.</p>}

      <AudioPlayer tracks={briefing(recent).map((n) => ({ id: n.id, title: n.plainTitle, lines: [`${CATEGORIES[n.category].label}. ${n.plainTitle}`, ...n.summaryBullets.slice(0, 3)] }))} />

      {tools.length > 0 && <ToolsSpotlight tools={tools} />}

      <div className="mb-5 grid gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <FilterPills name="view" label="Show" options={[{ value: "", label: "Unread" }, { value: "saved", label: "Saved" }, { value: "all", label: "All" }]} />
          <SearchBox placeholder="Search stories and tools" />
        </div>
        <FilterPills name="category" label="Category" options={[{ value: "", label: "All topics" }, ...CATEGORY_KEYS.map((c) => ({ value: c, label: CATEGORIES[c].label }))]} />
      </div>

      {items.length ? (
        <div className="grid gap-4 md:grid-cols-2">{items.map((item) => <NewsCard key={item.id} item={{ ...item, talkingPoint: item.talkingPoint || basicTalkingPoint(item.category, item.plainTitle) }} />)}</div>
      ) : (
        <EmptyState title={q ? `Nothing matches "${q}"` : view === "saved" ? "No saved stories yet" : category ? `Nothing new in ${CATEGORIES[category].label}` : "You are all caught up"} clearHref={q || category || view ? "/" : undefined}>
          {q ? "Try a shorter word or another topic." : view === "saved" ? "Press Save on a story to keep it here and add it to your roadmap." : "Refresh now for new stories, or switch to All to see older ones."}
        </EmptyState>
      )}
      {total > items.length && <div className="mt-6 text-center"><Link href={`/?${more}`} scroll={false} className="btn">Show more ({total - items.length} left)</Link></div>}
    </>
  );
}

/** One tool per story, so the same headline never fills several cards. */
function spotlight(items: { toolTags: string[]; url: string; plainTitle: string }[]): Tool[] {
  const tools = new Map<string, Tool>();
  for (const item of items) {
    const name = item.toolTags.find((t) => !tools.has(t.toLowerCase()));
    if (name) tools.set(name.toLowerCase(), { name, url: item.url, title: item.plainTitle });
  }
  return [...tools.values()].slice(0, 5);
}

/** About three minutes of listening: the newest story from each topic first, then the next newest. */
const BRIEFING_STORIES = 8;
function briefing<T extends { id: string; category: CategoryKey }>(items: T[]): T[] {
  const leads = CATEGORY_KEYS.flatMap((c) => items.find((i) => i.category === c) ?? []);
  return [...leads, ...items.filter((i) => !leads.includes(i))].slice(0, BRIEFING_STORIES);
}
