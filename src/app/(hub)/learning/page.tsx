import type { Metadata } from "next";
import { AddLearning } from "@/components/AddLearning";
import { FilterPills } from "@/components/Filters";
import { FocusCard } from "@/components/FocusCard";
import { LearningRow } from "@/components/LearningRow";
import { EmptyState } from "@/components/ui";
import { requirePageSession } from "@/lib/api";
import { LEARNING_STATUSES, LEARNING_STATUS_KEYS, TRACKS } from "@/lib/constants";
import { istDay, shiftDay, studyStreak } from "@/lib/dates";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Learning" };

export default async function LearningPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  await requirePageSession();
  const params = await searchParams;
  const status = LEARNING_STATUS_KEYS.find((s) => s === params.status);
  const today = istDay();
  const [items, days] = await Promise.all([
    db().learningItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    db().studySession.groupBy({ by: ["day"], _sum: { minutes: true }, orderBy: { day: "desc" }, take: 400 }),
  ]);
  const minutes = new Map(days.map((d) => [d.day, d._sum.minutes ?? 0]));
  const open = items.filter((i) => i.status !== "COMPLETED");
  const focus = open.find((i) => i.focusDay === today) ?? open.find((i) => i.status === "IN_PROGRESS") ?? open[0] ?? null;
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(today, i - 6);
    return { day, label: new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "narrow", timeZone: "UTC" }), minutes: minutes.get(day) ?? 0 };
  });
  const tracks = [...new Set([...TRACKS, ...items.map((i) => i.track)])];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Learn and build</h1>
        <AddLearning tracks={tracks} />
      </div>
      <FocusCard item={focus && { id: focus.id, title: focus.title, url: focus.url, track: focus.track }} today={today} minutesToday={minutes.get(today) ?? 0} streak={studyStreak(minutes.keys(), today)} week={week} />
      <div className="mb-6"><FilterPills name="status" label="Status" options={[{ value: "", label: "Everything" }, ...LEARNING_STATUS_KEYS.map((s) => ({ value: s, label: LEARNING_STATUSES[s] }))]} /></div>
      <div className="grid gap-8">
        {tracks.map((track) => {
          const all = items.filter((i) => i.track === track);
          const visible = all.filter((i) => !status || i.status === status);
          if (!visible.length) return null;
          const done = all.filter((i) => i.status === "COMPLETED").length;
          return (
            <section key={track}>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-bold">{track}</h2>
                <p className="shrink-0 text-sm text-muted">{done} of {all.length} done</p>
              </div>
              <ul className="card divide-y divide-line">{visible.map((i) => <LearningRow key={i.id} item={i} isFocus={i.id === focus?.id} />)}</ul>
            </section>
          );
        })}
      </div>
      {!items.some((i) => !status || i.status === status) && <EmptyState title={status ? `Nothing marked "${LEARNING_STATUSES[status]}" yet` : "Your learning list is empty"} clearHref={status ? "/learning" : undefined}>Add a resource, or save a story from the Radar to fill your queue.</EmptyState>}
    </>
  );
}
