import type { Metadata } from "next";
import { FilterPills } from "@/modules/shared/components/Filters";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { Curriculum } from "@/modules/growth/components/Curriculum";
import { ProjectCard } from "@/modules/portfolio/components/ProjectCard";
import { ProjectWalkthroughs } from "@/modules/portfolio/components/ProjectWalkthroughs";
import { MasterProfileEditor } from "@/modules/portfolio/components/MasterProfileEditor";
import { ResumeSummary } from "@/modules/portfolio/components/ResumeSummary";
import { AddWin, WinCard } from "@/modules/portfolio/components/WinsVault";
import { getMasterProfile, getProjectsWithLinks, getResumeSummary } from "@/modules/portfolio/data";
import { FOCUS, FOCUS_KEYS, parseFocus, portfolioUrl, type FocusKey } from "@/modules/portfolio/focus";

export const metadata: Metadata = { title: "Portfolio & Roadmap" };

const SECTIONS = [
  { value: "", label: "Portfolio" },
  { value: "projects", label: "Project walkthroughs" },
  { value: "curriculum", label: "Curriculum" },
];

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ section?: string | string[]; track?: string | string[]; project?: string | string[]; focus?: string | string[] }> }) {
  await requirePageSession();
  const params = await searchParams;
  const curriculum = params.section === "curriculum";
  return (
    <>
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Portfolio and roadmap</h1>
        <p className="mt-1 text-muted">What you have built, and what you are learning next.</p>
      </div>
      <div className="mb-6"><FilterPills name="section" label="Section" options={SECTIONS} /></div>
      {curriculum ? <Curriculum today={istDay()} trackId={typeof params.track === "string" ? params.track : ""} />
        : params.section === "projects" ? <ProjectWalkthroughs projectKey={typeof params.project === "string" ? params.project : ""} />
        : <Portfolio focus={parseFocus(params.focus)} />}
    </>
  );
}

const FOCUS_OPTIONS = [{ value: "", label: "Everything" }, ...FOCUS_KEYS.map((k) => ({ value: k, label: FOCUS[k].label }))];

async function Portfolio({ focus: focusKey }: { focus: FocusKey | null }) {
  const [allProjects, summary, allWins, master] = await Promise.all([getProjectsWithLinks(), getResumeSummary(), db().win.findMany({ orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: 200 }), getMasterProfile()]);
  const focus = focusKey ? FOCUS[focusKey] : null;
  // With a focus, its projects and the case studies that match come first. Nothing is hidden.
  const order = (focus?.projects ?? []) as readonly string[];
  const projects = focus ? [...allProjects].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) : allProjects;
  const leadName = focus ? projects[0]?.name : null;
  const matches = (w: (typeof allWins)[number]) => Boolean(focus && (w.project === leadName || focus.wins.test(`${w.title} ${w.problem} ${w.fix} ${w.impact}`)));
  const wins = focus ? [...allWins.filter(matches), ...allWins.filter((w) => !matches(w))] : allWins;
  const publicLink = focusKey ? portfolioUrl(focusKey) : null;
  return (
    <>
      <div className="mb-6"><FilterPills name="focus" label="Role focus" options={FOCUS_OPTIONS} /></div>
      {focus && (
        <section aria-label="Role focus" className="card mb-8 border-accent p-5">
          <p className="text-xs font-semibold tracking-wide text-accent uppercase">{focus.label} view</p>
          <h2 className="mt-1 text-2xl leading-snug font-bold tracking-tight">{focus.headline}</h2>
          <p className="mt-2 max-w-3xl text-muted">{focus.intro}</p>
          <p className="mt-3 text-sm break-all text-muted">
            {publicLink ? <>Link added under first emails for these roles: <a href={publicLink} target="_blank" rel="noopener noreferrer" className="font-medium text-ink underline">{publicLink}</a></>
              : "This tab needs your sign-in, so founders cannot open it. Set PORTFOLIO_PUBLIC_URL in .env to add a public link to your first emails."}
          </p>
        </section>
      )}
      <section aria-labelledby="demos">
        <h2 id="demos" className="text-2xl font-bold tracking-tight">Demo launcher</h2>
        <p className="mt-1 mb-4 text-muted">Open this tab before you share your screen. One click to each demo and repository.</p>
        <div className="grid gap-4 lg:grid-cols-3">
          {projects.map((p, i) => (focus && i === 0
            ? <div key={p.key} className="grid gap-1.5"><p className="text-xs font-semibold tracking-wide text-accent uppercase">Lead with this for {focus.label} roles</p><div className="rounded-2xl ring-2 ring-accent"><ProjectCard project={p} /></div></div>
            : <ProjectCard key={p.key} project={p} />))}
        </div>
      </section>

      <section aria-labelledby="wins" className="mt-12">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="wins" className="text-2xl font-bold tracking-tight">Career wins and case studies</h2>
            <p className="mt-1 text-muted">Problem, fix and impact for every finished piece of work. This is your evidence in salary talks and senior interviews.</p>
          </div>
          <AddWin projects={projects.map((p) => p.name)} today={istDay()} />
        </div>
        {wins.length ? (
          <div className="grid items-start gap-4 md:grid-cols-2">
            {wins.map((w) => (matches(w)
              ? <div key={w.id} className="grid gap-1.5"><p className="text-xs font-semibold tracking-wide text-accent uppercase">Matches {focus!.label} roles</p><WinCard win={w} /></div>
              : <WinCard key={w.id} win={w} />))}
          </div>
        ) : (
          <EmptyState title="No wins logged yet">Log one the same day you finish something: a production fix, an automation, a migration. Details fade within a week.</EmptyState>
        )}
      </section>

      <div className="mt-12"><ResumeSummary key={summary} initial={summary} /></div>
      <div className="mt-6"><MasterProfileEditor key={JSON.stringify(master.profile)} initial={master.profile} saved={master.saved} /></div>
    </>
  );
}
