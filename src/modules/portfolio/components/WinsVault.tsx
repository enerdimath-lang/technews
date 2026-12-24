"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { CopyButton, Dialog, ErrorText } from "@/modules/shared/components/ui";
import type { Win } from "@/generated/prisma/client";
import { formatDay } from "@/modules/shared/dates";

const PARTS = [
  { name: "problem", label: "Problem", placeholder: "What was broken, slow or done by hand, and who it hurt" },
  { name: "fix", label: "Architecture / fix", placeholder: "What you built or changed, and the key design choice" },
  { name: "impact", label: "Business impact", placeholder: "The measurable result: time saved, errors removed, money protected. Only numbers you can show." },
] as const;

export function AddWin({ projects, today }: { projects: string[]; today: string }) {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const ok = await run(() => api("/api/portfolio/wins", "POST", { title: value("title"), project: value("project"), problem: value("problem"), fix: value("fix"), impact: value("impact"), day: value("day") || undefined }));
    if (ok) setOpen(false);
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-primary"><Plus size={16} />Log a win</button>
      <Dialog title="Log a career win" open={open} onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="grid gap-4 text-sm font-semibold">
          <label className="grid gap-1.5">Title<input name="title" required maxLength={160} autoFocus placeholder="Made duplicate webhooks harmless" className="field font-normal" /></label>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <label className="grid gap-1.5">Project or client<input name="project" maxLength={80} list="win-projects" className="field font-normal" /></label>
            <label className="grid gap-1.5">Date<input name="day" type="date" defaultValue={today} max={today} className="field font-normal" /></label>
          </div>
          <datalist id="win-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
          {PARTS.map(({ name, label, placeholder }) => (
            <label key={name} className="grid gap-1.5">{label}<textarea name={name} required rows={3} maxLength={2000} placeholder={placeholder} className="field font-normal" /></label>
          ))}
          <ErrorText>{error}</ErrorText>
          <div><button disabled={busy} className="btn btn-primary">{busy ? "Saving…" : "Save win"}</button></div>
        </form>
      </Dialog>
    </>
  );
}

export function WinCard({ win }: { win: Win }) {
  const { run, busy, error } = useAction();
  const remove = () => { if (window.confirm(`Delete "${win.title}"?`)) void run(() => api(`/api/portfolio/wins/${win.id}`, "DELETE")); };
  const story = `${win.title}${win.project ? ` (${win.project})` : ""}\nProblem: ${win.problem}\nWhat I did: ${win.fix}\nResult: ${win.impact}`;
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-bold break-words">{win.title}</h3>
          <p className="mt-0.5 text-sm text-muted">{[win.project, formatDay(win.day)].filter(Boolean).join(", ")}</p>
        </div>
        <button onClick={remove} disabled={busy} aria-label={`Delete ${win.title}`} className="btn-icon -mt-2 -mr-2"><Trash2 size={17} /></button>
      </div>
      <dl className="mt-3 grid gap-3 leading-relaxed">
        {PARTS.map(({ name, label }) => (
          <div key={name}>
            <dt className="text-sm font-semibold text-muted">{label}</dt>
            <dd className={`whitespace-pre-wrap break-words ${name === "impact" ? "rounded-lg bg-sunken px-3.5 py-3 font-medium" : ""}`}>{win[name]}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4"><CopyButton text={story} label="Copy as an interview story" /></div>
      <ErrorText>{error}</ErrorText>
    </article>
  );
}
