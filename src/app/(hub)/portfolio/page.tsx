import type { Metadata } from "next";
import { FilterPills } from "@/modules/shared/components/Filters";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { Curriculum } from "@/modules/growth/components/Curriculum";
import { ProjectCard } from "@/modules/portfolio/components/ProjectCard";
import { ProjectWalkthroughs } from "@/modules/portfolio/components/ProjectWalkthroughs";
import { ResumeSummary } from "@/modules/portfolio/components/ResumeSummary";
import { AddWin, WinCard } from "@/modules/portfolio/components/WinsVault";
import { getProjectsWithLinks, getResumeSummary } from "@/modules/portfolio/data";

export const metadata: Metadata = { title: "Portfolio & Roadmap" };

const SECTIONS = [
  { value: "", label: "Portfolio" },
  { value: "projects", label: "Project walkthroughs" },
  { value: "curriculum", label: "Curriculum" },
];

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ section?: string | string[]; track?: string | string[]; project?: string | string[] }> }) {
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
        : <Portfolio />}
    </>
  );
}

async function Portfolio() {
  const [projects, summary, wins] = await Promise.all([getProjectsWithLinks(), getResumeSummary(), db().win.findMany({ orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: 200 })]);
  return (
    <>
      <section aria-labelledby="demos">
        <h2 id="demos" className="text-2xl font-bold tracking-tight">Demo launcher</h2>
        <p className="mt-1 mb-4 text-muted">Open this tab before you share your screen. One click to each demo and repository.</p>
        <div className="grid gap-4 lg:grid-cols-3">{projects.map((p) => <ProjectCard key={p.key} project={p} />)}</div>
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
          <div className="grid items-start gap-4 md:grid-cols-2">{wins.map((w) => <WinCard key={w.id} win={w} />)}</div>
        ) : (
          <EmptyState title="No wins logged yet">Log one the same day you finish something: a production fix, an automation, a migration. Details fade within a week.</EmptyState>
        )}
      </section>

      <div className="mt-12"><ResumeSummary key={summary} initial={summary} /></div>
    </>
  );
}
