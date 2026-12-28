import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FilterPills } from "@/modules/shared/components/Filters";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { dayStreak, istDay, shiftDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { DebriefCard, DebriefForm } from "@/modules/growth/components/DebriefLog";
import { DrillCard } from "@/modules/growth/components/DrillCard";
import { QuestionBank } from "@/modules/growth/components/QuestionBank";
import { Scorecard } from "@/modules/growth/components/Scorecard";
import { WeeklyScoreboard } from "@/modules/growth/components/WeeklyScoreboard";
import type { QuizFocus } from "@/modules/growth/curriculum";
import { resolveFocus } from "@/modules/mentor/focus";
import { FDE_PROMPTS, promptsFor, SPOKEN_PROMPTS } from "@/modules/growth/prompts";
import { weeklyScore } from "@/modules/growth/scoreboard";
import { isLlmConfigured } from "@/integrations/llm";
import { MentorChat } from "@/modules/mentor/components/MentorChat";
import { getMentorContext } from "@/modules/mentor/context";

export const metadata: Metadata = { title: "Mentor & Gym" };
export const maxDuration = 60;

const SECTIONS = [
  { value: "", label: "AI mentor" },
  { value: "today", label: "Today's 10 minutes" },
  { value: "debriefs", label: "Call debriefs" },
];

export default async function GrowthPage({ searchParams }: { searchParams: Promise<{ section?: string | string[]; sos?: string | string[]; focus?: string | string[] }> }) {
  await requirePageSession();
  const params = await searchParams;
  // The header's 5-minute challenge always opens the mentor.
  const sos = params.sos === "1";
  // The roadmap became the FDE curriculum on the Portfolio & Roadmap tab.
  if (params.section === "roadmap") redirect("/portfolio?section=curriculum");
  // "Quiz me on this module", "Practice this principle" and "Practice explaining this project" open the mentor on one topic.
  const focus = sos || typeof params.focus !== "string" ? null : resolveFocus(params.focus);
  const section = sos || focus ? "" : SECTIONS.find((s) => s.value === params.section)?.value ?? "";
  const today = istDay();
  const score = await weeklyScore(today);

  return (
    <>
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Voice mentor and confidence gym</h1>
        <p className="mt-1 text-muted">Talk to your mentor out loud, practise one answer, write three lines. Ten minutes beats an hour of scrolling.</p>
      </div>
      <WeeklyScoreboard score={score} />
      <div className="mb-6"><FilterPills name="section" label="Section" options={SECTIONS} /></div>
      {section === "debriefs" ? <Debriefs today={today} /> : section === "today" ? <Today today={today} /> : <Mentor today={today} sos={sos} focus={focus} />}
    </>
  );
}

async function Mentor({ today, sos, focus }: { today: string; sos: boolean; focus: QuizFocus | null }) {
  const ctx = await getMentorContext(today);
  const lines = { priority: ctx.accountability.priority, decision: ctx.accountability.decision, promise: ctx.accountability.promise };
  const filledToday = Object.values(lines).filter((l) => l.trim()).length;
  const week = await scorecardWeek(today);
  return (
    <div className="grid gap-6">
      <MentorChat key={sos ? "sos" : focus ? focus.id : "chat"} sos={sos} focus={focus && { id: focus.id, label: focus.label, kind: focus.kind }} aiEnabled={isLlmConfigured()} stats={{ readToday: ctx.news.readToday, unread: ctx.news.unread, appliedToday: ctx.jobs.appliedToday, followUpsDue: ctx.jobs.followUpsDue, streak: ctx.accountability.streak }} />
      {/* The key changes when the mentor logs a line, so the form shows what was saved. */}
      <Scorecard key={`${today}|${lines.priority}|${lines.decision}|${lines.promise}`} today={lines} streak={ctx.accountability.streak} week={week.map((d) => (d.isToday ? { ...d, filled: filledToday } : d))} />
      <DebriefForm today={today} />
    </div>
  );
}

const filledLines = (log: { priority: string; decision: string; promise: string } | undefined) => (log ? [log.priority, log.decision, log.promise].filter((l) => l.trim()).length : 0);

/** The last seven days of the accountability log, for the row of squares. */
async function scorecardWeek(today: string) {
  const logs = await db().dailyLog.findMany({ where: { day: { gte: shiftDay(today, -6) } } });
  const byDay = new Map(logs.map((log) => [log.day, log]));
  return Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(today, i - 6);
    return { day, label: new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "narrow", timeZone: "UTC" }), filled: filledLines(byDay.get(day)), isToday: day === today };
  });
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
