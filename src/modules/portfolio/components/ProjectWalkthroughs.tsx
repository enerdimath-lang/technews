import { ChevronDown, Mic } from "lucide-react";
import { FilterPills } from "@/modules/shared/components/Filters";
import { db } from "@/modules/shared/db";
import { TickItem } from "@/modules/growth/components/CurriculumControls";
import { masteryId, MASTERY_IDS, modulesOf, PROJECT_WALKTHROUGHS, walkthroughOf, type ProjectModule } from "@/modules/portfolio/projectModules";

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-1.5 overflow-hidden rounded-full bg-sunken">
      <div className="h-full rounded-full bg-accent" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-muted">{label}</h4>
      <p className="mt-0.5 leading-relaxed">{children}</p>
    </div>
  );
}

function ModuleCard({ module: m, itemId, understood }: { module: ProjectModule; itemId: string; understood: boolean }) {
  return (
    <details id={m.id} className="card group scroll-mt-20">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1 basis-56">
          <h4 className={`font-bold break-words ${understood ? "text-muted" : ""}`}>{m.name}</h4>
          <p className="font-mono text-xs break-all text-muted">{m.path}</p>
        </div>
        {understood && <span className="chip shrink-0 bg-accent-soft text-accent">Understood</span>}
        <ChevronDown size={17} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 border-t border-line px-4 py-4 wrap-anywhere sm:px-5 [&>*]:min-w-0">
        <Field label="What it does">{m.whatItDoes}</Field>
        <Field label="Why we built it">{m.whyWeBuiltIt}</Field>
        <Field label="How it works">{m.howItWorks}</Field>
        <div className="rounded-lg bg-sunken px-3.5 py-3">
          <h4 className="text-sm font-semibold text-muted">Say this in an interview</h4>
          <p className="mt-0.5 font-medium leading-relaxed">{m.interviewLine}</p>
        </div>
        <ul className="border-t border-line pt-2"><TickItem id={itemId} text={understood ? "Understood" : "Mark understood: I can explain this module without looking"} done={understood} endpoint="/api/portfolio/modules" /></ul>
      </div>
    </details>
  );
}

/** Every module of the three projects in simple English, with a mastery tick per module and a spoken practice session per project. */
export async function ProjectWalkthroughs({ projectKey }: { projectKey: string }) {
  const project = walkthroughOf(projectKey);
  const ticks = await db().curriculumProgress.findMany({ where: { itemId: { startsWith: "pm:" } }, select: { itemId: true } });
  const understood = new Set(ticks.map((t) => t.itemId).filter((id) => MASTERY_IDS.has(id)));
  const modules = modulesOf(project);
  const mastered = modules.filter((m) => understood.has(masteryId(project, m))).length;
  const count = (p: (typeof PROJECT_WALKTHROUGHS)[number]) => modulesOf(p).filter((m) => understood.has(masteryId(p, m))).length;

  return (
    <>
      <div className="mb-4">
        <FilterPills name="project" label="Project" options={PROJECT_WALKTHROUGHS.map((p, i) => ({ value: i === 0 ? "" : p.key, label: `${p.name} (${count(p)} of ${modulesOf(p).length})` }))} />
      </div>

      <section aria-labelledby="walkthrough" className="card mb-6 grid gap-4 p-5 wrap-anywhere [&>*]:min-w-0">
        <div>
          <h2 id="walkthrough" className="text-2xl font-bold tracking-tight">{project.name}: architecture and module walkthrough</h2>
          <p className="mt-1 leading-relaxed">{project.oneLine}</p>
          <ul className="mt-3 flex flex-wrap gap-1.5">{project.stack.map((s) => <li key={s} className="chip">{s}</li>)}</ul>
        </div>
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <p className="font-semibold">{mastered} of {modules.length} modules mastered</p>
            <p className="shrink-0 text-muted">{understood.size} of {MASTERY_IDS.size} across all three projects</p>
          </div>
          <Progress label={`${project.name} modules mastered`} done={mastered} total={modules.length} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* A full page load, so the mentor starts the session even if it is already open. */}
          <a href={`/growth?focus=project-${project.key}`} className="btn btn-primary max-w-full py-2 text-left whitespace-normal"><Mic size={16} className="shrink-0" />Practice explaining this project out loud</a>
          <p className="text-sm text-muted">The Voice Mentor asks about the flow and the modules, one question at a time.</p>
        </div>
        <p className="text-sm text-muted">Written from the project&apos;s code, README and architecture notes on 28 Dec 2026, not from a line-by-line audit. If the code has changed since, trust the code.</p>
      </section>

      <section aria-labelledby="flow" className="mb-8">
        <h3 id="flow" className="text-xl font-bold tracking-tight">Where it starts, where it ends</h3>
        <p className="mb-3 text-muted">{project.flow.title}</p>
        <ol className="card divide-y divide-line wrap-anywhere">
          {project.flow.steps.map((step, i) => (
            <li key={step.title} className="flex gap-3 px-4 py-3.5 sm:gap-4 sm:px-5">
              <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent tabular-nums">{i + 1}</span>
              <div className="min-w-0">
                <p className="font-semibold"><span className="sr-only">Step {i + 1}: </span>{step.title}</p>
                <p className="mt-0.5 leading-relaxed text-muted">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-8">
        {project.groups.map((group) => {
          const done = group.modules.filter((m) => understood.has(masteryId(project, m))).length;
          return (
            <section key={group.title} aria-label={group.title}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 className="text-lg font-bold">{group.title}</h3>
                <p className="shrink-0 text-sm text-muted tabular-nums">{plural(group.modules.length)} · {done} understood</p>
              </div>
              <div className="grid gap-2.5">{group.modules.map((m) => <ModuleCard key={m.id} module={m} itemId={masteryId(project, m)} understood={understood.has(masteryId(project, m))} />)}</div>
            </section>
          );
        })}
      </div>
    </>
  );
}

const plural = (n: number) => `${n} module${n === 1 ? "" : "s"}`;
