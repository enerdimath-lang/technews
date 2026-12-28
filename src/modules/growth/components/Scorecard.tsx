"use client";

import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";

type Lines = { priority: string; decision: string; promise: string };
const FIELDS: { name: keyof Lines; label: string; placeholder: string }[] = [
  { name: "priority", label: "Today's #1 priority", placeholder: "The one thing that makes today a success" },
  { name: "decision", label: "1 fast decision made", placeholder: "Something you decided in under two minutes" },
  { name: "promise", label: "1 promise kept", placeholder: "To yourself or to someone else" },
];

/** Three lines a day, saved in the database. A day counts toward the streak when all three are filled. */
export function Scorecard({ today, streak, week }: { today: Lines; streak: number; week: { day: string; label: string; filled: number; isToday: boolean }[] }) {
  const { run, busy, error } = useAction();
  const [lines, setLines] = useState(today);
  const [saved, setSaved] = useState(false);
  const filled = FIELDS.filter((f) => lines[f.name].trim()).length;
  const dirty = FIELDS.some((f) => lines[f.name] !== today[f.name]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaved(await run(() => api("/api/growth/daily-log", "PUT", lines)));
  }
  return (
    <section aria-labelledby="scorecard" className="grid overflow-hidden rounded-2xl bg-ink text-page md:grid-cols-[1fr_auto]">
      <form onSubmit={submit} className="min-w-0 p-5 sm:p-6">
        <h2 id="scorecard" className="font-semibold opacity-80">Daily accountability scorecard</h2>
        <div className="mt-3 grid gap-3">
          {FIELDS.map(({ name, label, placeholder }) => (
            <label key={name} className="grid gap-1 text-sm font-semibold">
              {label}
              <input value={lines[name]} maxLength={300} placeholder={placeholder} onChange={(e) => { setSaved(false); setLines({ ...lines, [name]: e.target.value }); }} className="min-h-10 w-full rounded-lg border border-page/30 bg-page/10 px-3 py-2 text-base font-normal text-page placeholder:text-page/50 sm:text-sm" />
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button disabled={busy || !dirty} className="btn border-transparent bg-page text-ink hover:bg-page hover:opacity-90">{busy ? "Saving…" : "Save today"}</button>
          <p aria-live="polite" className="text-sm opacity-80">{saved && !dirty ? "Saved." : `${filled} of 3 filled`}</p>
        </div>
        <ErrorText>{error}</ErrorText>
      </form>
      <div className="flex flex-col justify-between gap-5 border-t border-page/20 p-5 sm:p-6 md:w-72 md:border-t-0 md:border-l">
        <div>
          <p className="text-4xl leading-none font-bold tabular-nums">{streak}</p>
          <p className="mt-1 font-semibold">day streak</p>
          <p className="mt-1 text-sm opacity-80">{streak > 0 ? "Fill all three lines today to keep it." : "Fill all three lines to start one."}</p>
        </div>
        <ol className="flex justify-between" aria-label="Last 7 days">
          {week.map((d) => (
            <li key={d.day} aria-label={`${d.day}: ${d.filled} of 3 lines`} className="grid justify-items-center gap-1.5 text-xs">
              <span className={`size-7 rounded-lg border border-page/40 ${d.filled === 3 ? "bg-page" : d.filled > 0 ? "bg-page/40" : ""}`} />
              <span className={d.isToday ? "font-bold" : "opacity-80"}>{d.label}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
