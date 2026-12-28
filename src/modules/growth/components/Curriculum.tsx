import { BookOpen, ChevronDown, ExternalLink, Mic, Play } from "lucide-react";
import { FilterPills } from "@/modules/shared/components/Filters";
import { CopyButton } from "@/modules/shared/components/ui";
import { dayStreak, shiftDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { PaceToggle, PlanStart, StudyTimer, TickItem } from "@/modules/growth/components/CurriculumControls";
import { ExtraReading } from "@/modules/growth/components/ExtraReading";
import type { ModuleNotes } from "@/modules/growth/curriculumNotes";
import {
  daysFor, hoursLeft, ITEM_IDS, itemsOf, MASTERY_TRACKS, PACES, PLAN_WEEKS, planWeek, PRINCIPLES, STUDY_DAYS_PER_WEEK, trackOf, weeksFor,
  type CurriculumModule, type PaceKey,
} from "@/modules/growth/curriculum";

const duration = (minutes: number) => {
  const [h, m] = [Math.floor(minutes / 60), Math.round(minutes % 60)];
  return h ? `${h} hr${m ? ` ${m} min` : ""}` : `${m} min`;
};
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-1.5 overflow-hidden rounded-full bg-sunken">
      <div className="h-full rounded-full bg-accent" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </div>
  );
}

/** A full page load, so the mentor starts the quiz even if it is already open. */
function MentorLink({ focus, children }: { focus: string; children: React.ReactNode }) {
  return <a href={`/growth?focus=${focus}`} className="btn"><Mic size={15} />{children}</a>;
}

/** The two-minute read: what it is, the rules to remember, and interview answers to say out loud. */
function NotesPanel({ notes }: { notes: ModuleNotes }) {
  return (
    <details className="group/notes min-w-0 rounded-xl border border-accent">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl bg-accent-soft px-4 py-2.5 font-semibold text-accent group-open/notes:rounded-b-none [&::-webkit-details-marker]:hidden">
        <BookOpen size={17} className="shrink-0" />
        <span className="flex-1">Read simple notes and interview answers</span>
        <ChevronDown size={17} className="shrink-0 transition-transform group-open/notes:rotate-180" />
      </summary>
      <div className="grid gap-5 px-4 py-4 [&>*]:min-w-0">
        <div>
          <h4 className="text-sm font-semibold text-muted">In simple words</h4>
          <p className="mt-1 leading-relaxed">{notes.simpleConcept}</p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-muted">Key rules to remember</h4>
          <ul className="mt-1 list-disc space-y-1.5 pl-5 leading-relaxed marker:text-muted">{notes.keyRulesOrSyntax.map((rule) => <li key={rule}>{rule}</li>)}</ul>
        </div>
        {notes.example && (
          <div>
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-muted">Example</h4>
              <CopyButton text={notes.example} label="Copy example" />
            </div>
            <pre className="mt-1.5 overflow-x-auto rounded-lg bg-sunken p-3.5 text-[13px] leading-relaxed"><code>{notes.example}</code></pre>
          </div>
        )}
        <div>
          <h4 className="text-sm font-semibold text-muted">Interview questions: read the answers out loud</h4>
          <dl className="mt-1.5 grid gap-3">
            {notes.interviewQnA.map((qa) => (
              <div key={qa.question} className="rounded-lg bg-sunken px-3.5 py-3">
                <dt className="font-semibold leading-snug">{qa.question}</dt>
                <dd className="mt-1.5 leading-relaxed">{qa.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </details>
  );
}

function ModuleCard({ module: m, done, pace, studied, open, thisWeek }: { module: CurriculumModule; done: ReadonlySet<string>; pace: PaceKey; studied: number; open: boolean; thisWeek: boolean }) {
  const items = itemsOf(m);
  const ticked = items.filter((i) => done.has(i.id)).length;
  const complete = ticked === items.length;
  const topics = items.filter((i) => i.kind === "topic");
  const assignments = items.filter((i) => i.kind === "assignment");
  return (
    <details id={m.id} open={open} className="card group scroll-mt-20">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="chip shrink-0">{m.label}</span>
        <h3 className={`min-w-0 flex-1 basis-56 font-bold break-words ${complete ? "text-muted" : ""}`}>{m.title}</h3>
        {thisWeek && !complete && <span className="chip shrink-0 bg-accent-soft text-accent">This week</span>}
        <span className={`shrink-0 text-sm tabular-nums ${complete ? "font-semibold text-accent" : "text-muted"}`}>{complete ? "Done" : `${ticked} of ${items.length}`}</span>
        <div className="w-full"><Progress label={`${m.title} progress`} done={ticked} total={items.length} /></div>
      </summary>
      <div className="grid gap-5 border-t border-line px-4 py-4 sm:px-5">
        <div>
          <p className="leading-relaxed">{m.summary}</p>
          <p className="mt-1 text-sm text-muted">About {plural(m.hours, "hour")}: {plural(daysFor(m.hours, pace), "study day")} at {PACES[pace].perDay}.{studied > 0 && ` ${duration(studied)} logged so far.`}</p>
        </div>
        <NotesPanel notes={m.notes} />
        <div>
          <h4 className="text-sm font-semibold text-muted">Topics</h4>
          <ul className="mt-1">{topics.map((i) => <TickItem key={i.id} id={i.id} text={i.text} done={done.has(i.id)} />)}</ul>
        </div>
        {assignments.length > 0 && (
          <div>
            <h4 className="text-sm font-semibold text-muted">{assignments.length === 1 ? "Assignment" : "Assignments"}</h4>
            <ul className="mt-1">{assignments.map((i) => <TickItem key={i.id} id={i.id} text={i.text} done={done.has(i.id)} />)}</ul>
          </div>
        )}
        <div>
          <h4 className="text-sm font-semibold text-muted">Video tutorials</h4>
          <ul className="mt-1.5 flex flex-wrap gap-2">
            {m.videos.map((video) => (
              <li key={video.url}><a href={video.url} target="_blank" rel="noopener noreferrer" title="Opens a YouTube search in a new tab" className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-3 text-sm font-medium text-accent hover:opacity-85"><Play size={13} fill="currentColor" aria-hidden />Watch video: {video.label}<span className="sr-only"> (opens YouTube in a new tab)</span></a></li>
            ))}
          </ul>
          <details className="group/docs mt-3">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">Reference docs ({m.resources.length})<ChevronDown size={15} className="transition-transform group-open/docs:rotate-180" /></summary>
            <ul className="mt-2 flex flex-wrap gap-2">
              {m.resources.map((link) => (
                <li key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium hover:bg-sunken">{link.label}<ExternalLink size={13} className="text-muted" aria-label="(opens in a new tab)" /></a></li>
              ))}
            </ul>
          </details>
        </div>
        <div className="flex flex-wrap items-start gap-3 border-t border-line pt-4">
          <StudyTimer moduleId={m.id} />
          <MentorLink focus={m.id}>Quiz me on this module</MentorLink>
        </div>
      </div>
    </details>
  );
}

/** The curriculum and daily study tracker: three mastery tracks that share ticks, the study timer and the pace. */
export async function Curriculum({ today, trackId }: { today: string; trackId: string }) {
  const track = trackOf(trackId);
  const timed = { moduleId: { not: null } };
  const [ticks, plan, byModule, byDay] = await Promise.all([
    db().curriculumProgress.findMany({ select: { itemId: true } }),
    db().studyPlan.findUnique({ where: { id: "me" } }),
    db().studySession.groupBy({ by: ["moduleId"], where: timed, _sum: { minutes: true } }),
    // A streak longer than this is not worth a bigger query.
    db().studySession.groupBy({ by: ["day"], where: { ...timed, day: { gte: shiftDay(today, -400) } }, _sum: { minutes: true } }),
  ]);
  const done = new Set(ticks.map((t) => t.itemId).filter((id) => ITEM_IDS.has(id)));
  const pace: PaceKey = plan?.pace ?? "WORKDAY";
  const startDay = plan?.startDay ?? null;
  const week = track.planned && startDay ? planWeek(startDay, today) : null;

  const studiedBy = new Map(byModule.map((row) => [row.moduleId!, row._sum.minutes ?? 0]));
  const studiedToday = byDay.find((row) => row.day === today)?._sum.minutes ?? 0;
  const streak = dayStreak(byDay.map((row) => row.day), today);

  const modules = track.sections.flatMap((s) => s.modules);
  const trackItems = modules.flatMap(itemsOf);
  const trackDone = trackItems.filter((i) => done.has(i.id)).length;
  // The core is everything except the bonus section.
  const core = track.sections.filter((s) => s.id !== "sap-bonus").flatMap((s) => s.modules);
  const coreHours = core.reduce((sum, m) => sum + m.hours, 0);
  const coreLeft = core.reduce((sum, m) => sum + hoursLeft(m, done), 0);
  const neededPerDay = Math.ceil((coreHours * 60) / (PLAN_WEEKS * STUDY_DAYS_PER_WEEK) / 5) * 5;
  const next = modules.find((m) => itemsOf(m).some((i) => !done.has(i.id)));
  const target = PACES[pace].studyMinutes;

  return (
    <>
      <div className="mb-4"><FilterPills name="track" label="Mastery track" options={MASTERY_TRACKS.map((t) => ({ value: t.id, label: t.label }))} /></div>
      <section aria-labelledby="curriculum" className="card mb-6 grid gap-5 p-5">
        <div>
          <h2 id="curriculum" className="text-2xl font-bold tracking-tight">{track.title}</h2>
          <p className="mt-1 text-muted">{track.blurb} Tick topics as you learn them, run the timer while you study, and let the Voice Mentor quiz you.</p>
        </div>
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <p className="font-semibold">{trackDone} of {trackItems.length} topics and assignments done</p>
            <p className="shrink-0 text-muted">{!track.planned ? `${plural(modules.length, "module")}, about ${plural(coreHours, "hour")}` : week === null ? "Plan not started" : week <= PLAN_WEEKS ? `Week ${week} of ${PLAN_WEEKS}` : `Week ${week}: past the ${PLAN_WEEKS}-week plan`}</p>
          </div>
          <Progress label="Track progress" done={trackDone} total={trackItems.length} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-sm font-semibold text-muted">Study pace</p>
            <PaceToggle pace={pace} />
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {PACES[pace].blocks.map((b) => <li key={b.label} className="chip">{b.href ? <a href={b.href} className="hover:underline">{b.label}: {duration(b.minutes)}</a> : `${b.label}: ${duration(b.minutes)}`}</li>)}
            </ul>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-muted">Today</p>
            <p className="font-semibold">{duration(studiedToday)} of {duration(target)} studied{studiedToday >= target ? ". Target met." : ""}</p>
            <div className="mt-1.5"><Progress label="Today's study time" done={Math.min(studiedToday, target)} total={target} /></div>
            <p className="mt-1.5 text-sm text-muted">{streak ? `${plural(streak, "day")} in a row with study time logged.` : "Start the timer on a module to log today's study time."}</p>
          </div>
        </div>
        <p className="rounded-lg bg-sunken px-3.5 py-3 text-sm leading-relaxed">
          {coreLeft > 0
            ? <>About {plural(Math.ceil(coreLeft), "hour")} of {track.planned ? "the core curriculum" : "this track"} are left: roughly <strong>{plural(weeksFor(coreLeft, pace), "week")}</strong> at {PACES[pace].perDay} of study, {STUDY_DAYS_PER_WEEK} days a week. </>
            : <>{track.planned ? "The core curriculum" : "This track"} is complete. </>}
          {track.planned && <>Finishing all of it in {PLAN_WEEKS} weeks needs about {duration(neededPerDay)} of study a day. </>}The hours are estimates, so adjust as you go.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {track.planned ? <PlanStart startDay={startDay} today={today} /> : <span />}
          {next && <a href={`#${next.id}`} className="btn max-w-full justify-start py-2 text-left whitespace-normal">Up next: {next.label}, {next.title}</a>}
        </div>
      </section>

      <nav aria-label="Curriculum sections" className="scrollbar-none -mx-4 mb-8 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {[...(track.planned ? [...track.sections.map((s) => ({ id: s.id, title: s.title.split(":")[0]! })), { id: "principles", title: "Section 4" }] : modules.map((m) => ({ id: m.id, title: m.label }))), { id: "extra-reading", title: "Extra reading" }].map((s) => (
          <a key={s.id} href={`#${s.id}`} className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-line bg-surface px-3.5 text-sm font-medium hover:bg-sunken">{s.title}</a>
        ))}
      </nav>

      <div className="grid gap-10">
        {track.sections.map((section) => {
          const items = section.modules.flatMap(itemsOf);
          const ticked = items.filter((i) => done.has(i.id)).length;
          return (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-20">
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
                <h2 id={`${section.id}-title`} className="text-xl font-bold tracking-tight">{section.title}</h2>
                <p className="shrink-0 text-sm text-muted">{section.when} · {ticked} of {items.length}</p>
              </div>
              <p className="mb-3 max-w-3xl text-muted">{section.blurb}</p>
              <div className="grid gap-3">
                {section.modules.map((m) => (
                  <ModuleCard key={m.id} module={m} done={done} pace={pace} studied={studiedBy.get(m.id) ?? 0} open={m.id === next?.id} thisWeek={week !== null && m.weeks !== null && week >= m.weeks[0] && week <= m.weeks[1]} />
                ))}
              </div>
            </section>
          );
        })}

        {track.planned && <section id="principles" aria-labelledby="principles-title" className="scroll-mt-20">
          <h2 id="principles-title" className="text-xl font-bold tracking-tight">Section 4: The 12 principles of a great Forward Deployed Engineer</h2>
          <p className="mb-3 max-w-3xl text-muted">Technical skills get you shortlisted. These decide whether you succeed on the client floor. Practise each one out loud with the Voice Mentor.</p>
          <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {PRINCIPLES.map((p) => (
              <li key={p.n} className="card flex flex-col p-5">
                <p className="text-sm font-semibold text-accent tabular-nums">Principle {p.n}</p>
                <h3 className="mt-0.5 text-lg font-bold">{p.title}</h3>
                <p className="mt-1 font-medium leading-snug">{p.short}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{p.detail}</p>
                <div className="mt-auto pt-4"><MentorLink focus={`principle-${p.n}`}>Practice this principle</MentorLink></div>
              </li>
            ))}
          </ol>
        </section>}

        <ExtraReading />
      </div>
    </>
  );
}
