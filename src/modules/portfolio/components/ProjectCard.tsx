"use client";

import { ExternalLink, FolderGit2, Link2, MonitorPlay } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { CopyButton, Dialog, ErrorText } from "@/modules/shared/components/ui";
import type { ProjectWithLinks } from "@/modules/portfolio/data";

/** One project, ready to open while you share your screen. */
export function ProjectCard({ project }: { project: ProjectWithLinks }) {
  const { run, busy, error } = useAction();
  const [editing, setEditing] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await run(() => api(`/api/portfolio/links/${project.key}`, "PUT", { demoUrl: String(form.get("demoUrl") ?? ""), repoUrl: String(form.get("repoUrl") ?? "") }));
    if (ok) setEditing(false);
  }
  return (
    <article className="card flex min-w-0 flex-col p-5">
      <h3 className="text-xl font-bold">{project.name}</h3>
      <p className="mt-1 leading-relaxed text-muted">{project.tagline}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">{project.stack.map((s) => <span key={s} className="chip">{s}</span>)}</div>
      <p className="mt-4 text-sm font-semibold text-muted">Show these three things</p>
      <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed marker:font-bold marker:text-muted">{project.demoPoints.map((p) => <li key={p}>{p}</li>)}</ol>
      <div className="mt-auto grid gap-2 pt-5">
        {project.demoUrl
          ? <a href={project.demoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary"><MonitorPlay size={16} />Open live demo<ExternalLink size={14} aria-label="(opens in a new tab)" /></a>
          : <button onClick={() => setEditing(true)} className="btn border-dashed"><MonitorPlay size={16} />Add the live demo link</button>}
        {project.repoUrl
          ? <a href={project.repoUrl} target="_blank" rel="noopener noreferrer" className="btn"><FolderGit2 size={16} />Open GitHub repo<ExternalLink size={14} aria-label="(opens in a new tab)" /></a>
          : <button onClick={() => setEditing(true)} className="btn border-dashed"><FolderGit2 size={16} />Add the GitHub link</button>}
        <div className="flex flex-wrap gap-2">
          {(project.demoUrl ?? project.repoUrl) && <CopyButton text={[project.demoUrl, project.repoUrl].filter(Boolean).join("\n")} label="Copy links" />}
          <button onClick={() => setEditing(true)} className="btn"><Link2 size={16} />Edit links</button>
        </div>
      </div>
      <Dialog title={`Links for ${project.name}`} open={editing} onClose={() => setEditing(false)}>
        <form onSubmit={submit} className="grid gap-4 text-sm font-semibold">
          <label className="grid gap-1.5">Live demo<input name="demoUrl" type="url" defaultValue={project.demoUrl ?? ""} placeholder="https://" autoFocus className="field font-normal" /></label>
          <label className="grid gap-1.5">GitHub repository<input name="repoUrl" type="url" defaultValue={project.repoUrl ?? ""} placeholder="https://github.com/…" className="field font-normal" /></label>
          <p className="font-normal text-muted">Leave a field empty to hide that button. A private repository only opens for people you have given access.</p>
          <ErrorText>{error}</ErrorText>
          <div><button disabled={busy} className="btn btn-primary">{busy ? "Saving…" : "Save links"}</button></div>
        </form>
      </Dialog>
    </article>
  );
}
