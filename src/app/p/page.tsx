import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getMasterProfile, getProjectsWithLinks } from "@/modules/portfolio/data";
import { FOCUS, FOCUS_KEYS, parseFocus, publicPageEnabled } from "@/modules/portfolio/focus";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Portfolio" };

/**
 * The portfolio as a founder sees it, with no sign-in: the link that goes under a first email.
 * It shows the projects and nothing private (no wins, no pipeline). It exists only while
 * PORTFOLIO_PUBLIC_URL points at this page; otherwise it is a 404.
 */
export default async function PublicPortfolioPage({ searchParams }: { searchParams: Promise<{ focus?: string | string[] }> }) {
  if (!publicPageEnabled()) notFound();
  const focusKey = parseFocus((await searchParams).focus) ?? "fullstack";
  const focus = FOCUS[focusKey];
  const [projects, { profile }] = await Promise.all([getProjectsWithLinks(), getMasterProfile()]);
  const order = focus.projects as readonly string[];
  const sorted = [...projects].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <header>
        {profile.name && <p className="text-sm font-semibold tracking-wide text-muted uppercase">{profile.name}</p>}
        <h1 className="mt-1 text-3xl leading-tight font-bold tracking-tight sm:text-4xl">{focus.headline}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted">{focus.intro}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {profile.email && <a href={`mailto:${profile.email}`} className="btn btn-primary">Email me</a>}
          {profile.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="btn">{l.label}</a>)}
        </div>
      </header>

      <section aria-label="Projects" className="mt-10 grid gap-4">
        {sorted.map((p, i) => (
          <article key={p.key} className={`card p-5 ${i === 0 ? "border-accent ring-1 ring-accent" : ""}`}>
            {i === 0 && <p className="mb-1 text-xs font-semibold tracking-wide text-accent uppercase">Most relevant to this role</p>}
            <h2 className="text-xl font-bold">{p.name}</h2>
            <p className="mt-0.5 text-muted">{p.tagline}</p>
            <p className="mt-2 flex flex-wrap gap-1.5">{p.stack.map((s) => <span key={s} className="chip">{s}</span>)}</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed">{p.demoPoints.map((d) => <li key={d}>{d}</li>)}</ul>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.demoUrl && <a href={p.demoUrl} target="_blank" rel="noopener noreferrer" className="btn">Live demo</a>}
              {p.repoUrl && <a href={p.repoUrl} target="_blank" rel="noopener noreferrer" className="btn">Source code</a>}
            </div>
          </article>
        ))}
      </section>

      <nav aria-label="Other views" className="mt-10 flex flex-wrap items-center gap-1.5 text-sm">
        <span className="text-muted">See this page for:</span>
        {FOCUS_KEYS.map((k) => <Link key={k} href={`/p?focus=${k}`} aria-current={k === focusKey ? "page" : undefined} className="rounded-full border border-line px-3 py-1 hover:bg-sunken aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-page">{FOCUS[k].label}</Link>)}
      </nav>
    </main>
  );
}
