"use client";

import { Trash2 } from "lucide-react";
import { useRef } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";
import type { Debrief } from "@/generated/prisma/client";
import { formatDay } from "@/modules/shared/dates";

const NOTES = [
  { name: "wentWell", label: "What went well", placeholder: "An answer that landed, a question you asked" },
  { name: "hesitated", label: "Where I hesitated", placeholder: "The exact question, and what you said" },
  { name: "betterAnswer", label: "Better answer next time", placeholder: "Write the answer you wish you had given, in full sentences" },
] as const;

/** Fill this in within an hour of the call, while you still remember the exact words. */
export function DebriefForm({ today }: { today: string }) {
  const { run, busy, error } = useAction();
  const form = useRef<HTMLFormElement>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    const ok = await run(() => api("/api/growth/debriefs", "POST", { company: value("company"), callDay: value("callDay") || undefined, wentWell: value("wentWell"), hesitated: value("hesitated"), betterAnswer: value("betterAnswer") }));
    if (ok) form.current?.reset();
  }
  return (
    <form ref={form} onSubmit={submit} className="card grid gap-4 p-5 text-sm font-semibold">
      <div>
        <h2 className="text-lg font-bold">60-second debrief</h2>
        <p className="mt-0.5 font-normal text-muted">After every interview or client call. Each one you log counts as a live call this week.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <label className="grid gap-1.5">Company or client<input name="company" required maxLength={120} className="field font-normal" /></label>
        <label className="grid gap-1.5">Date of the call<input name="callDay" type="date" defaultValue={today} max={today} className="field font-normal" /></label>
      </div>
      {NOTES.map(({ name, label, placeholder }) => (
        <label key={name} className="grid gap-1.5">{label}<textarea name={name} rows={2} maxLength={2000} placeholder={placeholder} className="field font-normal" /></label>
      ))}
      <ErrorText>{error}</ErrorText>
      <div><button disabled={busy} className="btn btn-primary">{busy ? "Saving…" : "Save debrief"}</button></div>
    </form>
  );
}

export function DebriefCard({ debrief }: { debrief: Debrief }) {
  const { run, busy, error } = useAction();
  const remove = () => { if (window.confirm(`Delete the debrief for ${debrief.company}?`)) void run(() => api(`/api/growth/debriefs/${debrief.id}`, "DELETE")); };
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-bold break-words">{debrief.company}</h3>
          <p className="mt-0.5 text-sm text-muted">{formatDay(debrief.callDay)}</p>
        </div>
        <button onClick={remove} disabled={busy} aria-label={`Delete the debrief for ${debrief.company}`} className="btn-icon -mt-2 -mr-2"><Trash2 size={17} /></button>
      </div>
      <dl className="mt-3 grid gap-3 leading-relaxed">
        {NOTES.map(({ name, label }) => debrief[name] && (
          <div key={name}>
            <dt className="text-sm font-semibold text-muted">{label}</dt>
            <dd className={`whitespace-pre-wrap break-words ${name === "betterAnswer" ? "rounded-lg bg-sunken px-3.5 py-3" : ""}`}>{debrief[name]}</dd>
          </div>
        ))}
      </dl>
      <ErrorText>{error}</ErrorText>
    </article>
  );
}
