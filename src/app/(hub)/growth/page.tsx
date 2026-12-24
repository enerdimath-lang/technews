import type { Metadata } from "next";
import { FilterPills } from "@/modules/shared/components/Filters";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { TRACKS } from "@/modules/shared/constants";
import { dayStreak, istDay, shiftDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { AddLearning } from "@/modules/growth/components/AddLearning";
import { DebriefCard, DebriefForm } from "@/modules/growth/components/DebriefLog";
import { DrillCard } from "@/modules/growth/components/DrillCard";
import { QuestionBank } from "@/modules/growth/components/QuestionBank";
import { RoadmapRow } from "@/modules/growth/components/RoadmapRow";
import { Scorecard } from "@/modules/growth/components/Scorecard";
import { WeeklyScoreboard } from "@/modules/growth/components/WeeklyScoreboard";
import { FDE_PROMPTS, promptsFor, SPOKEN_PROMPTS } from "@/modules/growth/prompts";
import { weeklyScore } from "@/modules/growth/scoreboard";

export const metadata: Metadata = { title: "Growth Gym" };

const SECTIONS = [
  { value: "", label: "Today's 10 minutes" },
  { value: "debriefs", label: "Call debriefs" },
  { value: "roadmap", label: "FDE roadmap" },
];

export default async function GrowthPage({ searchParams }: { searchParams: Promise<{ section?: string | string[] }> }) {
  await requirePageSession();
  const params = await searchParams;
  const section = SECTIONS.find((s) => s.value === params.section)?.value ?? "";
  const today = istDay();
  const score = await weeklyScore(today);

  return (
    <>
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Growth and confidence gym</h1>
        <p className="mt-1 text-muted">Ten minutes a day: speak one answer out loud, write three lines, ask better questions.</p>
      </div>
      <WeeklyScoreboard score={score} />
      <div className="mb-6"><FilterPills name="section" label="Section" options={SECTIONS} /></div>
      {section === "debriefs" ? <Debriefs today={today} /> : section === "roadmap" ? <Roadmap /> : <Today today={today} />}
    </>
  );
}

async function Today({ today }: { today: string }) {
  const [logs, practised] = await Promise.all([
    db().dailyLog.findMany({ where: { day: { gte: shiftDay(today, -400) } }, orderBy: { day: "desc" } }),
    db().practiceSession.findMany({ where: { day: today }, select: { promptId: true } }),
  ]);
  const filled = (log: { priority: string; decision: string; promise: string } | undefined) => (log ? [log.priority, log.decision, log.promise].filter((l) => l.trim()).length : 0);
  const byDay = new Map(logs.map((log) => [log.day, log]));
  const mine = byDay.get(today);
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(today, i - 6);
    return { day, label: new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "narrow", timeZone: "UTC" }), filled: filled(byDay.get(day)), isToday: day === today };
  });
  const { fdeIndex, spokenIndex } = promptsFor(today);
  const done = (kind: "fde" | "say") => practised.some((p) => p.promptId.startsWith(`${kind}-`));

  return (
    <div className="grid gap-6">
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <DrillCard heading="FDE and system design" prompts={FDE_PROMPTS} startIndex={fdeIndex} doneToday={done("fde")} />
        <DrillCard heading="Explain it out loud" prompts={SPOKEN_PROMPTS} startIndex={spokenIndex} doneToday={done("say")} />
      </div>
      <Scorecard key={today} today={{ priority: mine?.priority ?? "", decision: mine?.decision ?? "", promise: mine?.promise ?? "" }} streak={dayStreak(logs.filter((log) => filled(log) === 3).map((log) => log.day), today)} week={week} />
      <QuestionBank />
    </div>
  );
}

async function Debriefs({ today }: { today: string }) {
  const debriefs = await db().debrief.findMany({ orderBy: [{ callDay: "desc" }, { createdAt: "desc" }], take: 100 });
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_1fr]">
      <DebriefForm today={today} />
      {debriefs.length ? (
        <div className="grid gap-4">{debriefs.map((d) => <DebriefCard key={d.id} debrief={d} />)}</div>
      ) : (
        <EmptyState title="No debriefs yet">After your next interview or client call, spend one minute here. Reading these before the next call is the fastest way to stop repeating a hesitation.</EmptyState>
      )}
    </div>
  );
}

async function Roadmap() {
  const items = await db().learningItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  const tracks = [...new Set([...TRACKS, ...items.map((i) => i.track)])];
  const doneCount = items.filter((i) => i.status === "COMPLETED").length;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">{doneCount} of {items.length} steps done. Pick the next unticked step when you have free time: every link opens official documentation.</p>
        <AddLearning tracks={tracks} />
      </div>
      <div className="grid gap-8">
        {tracks.map((track) => {
          const steps = items.filter((i) => i.track === track);
          if (!steps.length) return null;
          const done = steps.filter((i) => i.status === "COMPLETED").length;
          return (
            <section key={track}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold">{track}</h2>
                <p className="shrink-0 text-sm text-muted">{done} of {steps.length}</p>
              </div>
              <div role="progressbar" aria-label={`${track} progress`} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} className="mb-3 h-1.5 overflow-hidden rounded-full bg-sunken">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(done / steps.length) * 100}%` }} />
              </div>
              <ul className="card divide-y divide-line">{steps.map((i) => <RoadmapRow key={i.id} item={i} />)}</ul>
            </section>
          );
        })}
      </div>
      {!items.length && <EmptyState title="Your roadmap is empty">Add a step, or save a story from the Tech Radar to study it later.</EmptyState>}
    </>
  );
}
