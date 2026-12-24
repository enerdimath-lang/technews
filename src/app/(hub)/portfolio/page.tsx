import type { Metadata } from "next";
import { EmptyState } from "@/modules/shared/components/ui";
import { requirePageSession } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { ProjectCard } from "@/modules/portfolio/components/ProjectCard";
import { ResumeSummary } from "@/modules/portfolio/components/ResumeSummary";
import { AddWin, WinCard } from "@/modules/portfolio/components/WinsVault";
import { getProjectsWithLinks, getResumeSummary } from "@/modules/portfolio/data";

export const metadata: Metadata = { title: "Portfolio" };

export default async function PortfolioPage() {
  await requirePageSession();
  const [projects, summary, wins] = await Promise.all([getProjectsWithLinks(), getResumeSummary(), db().win.findMany({ orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: 200 })]);
  return (
    <>
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Portfolio and demo launcher</h1>
        <p className="mt-1 text-muted">Open this tab before you share your screen. One click to each demo and repository.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">{projects.map((p) => <ProjectCard key={p.key} project={p} />)}</div>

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
