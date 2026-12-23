"use client";

import { ExternalLink, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { api, useAction } from "@/components/client";
import { ErrorText } from "@/components/ui";
import { DAILY_FOCUS_MINUTES } from "@/lib/constants";

type Timer = { day: string; elapsedMs: number; startedAt: number | null };
const KEY = "focus-timer";
const TOTAL = DAILY_FOCUS_MINUTES * 60_000;

// The timer lives in localStorage, so it survives reloads and tab switches.
const listeners = new Set<() => void>();
let fallback: string | null = null; // Used when the browser blocks storage.
function readTimer() {
  try {
    return localStorage.getItem(KEY) ?? fallback;
  } catch {
    return fallback;
  }
}
function writeTimer(timer: Timer) {
  fallback = JSON.stringify(timer);
  try {
    localStorage.setItem(KEY, fallback);
  } catch {
    // The timer still works until the page is closed.
  }
  listeners.forEach((notify) => notify());
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}
function parseTimer(raw: string | null, today: string): Timer {
  try {
    const saved = JSON.parse(raw ?? "null") as Timer | null;
    if (saved?.day === today && Number.isFinite(saved.elapsedMs)) return saved;
  } catch {
    // Unreadable storage: start fresh.
  }
  return { day: today, elapsedMs: 0, startedAt: null };
}

type Props = {
  item: { id: string; title: string; url: string | null; track: string } | null;
  today: string;
  minutesToday: number;
  streak: number;
  week: { day: string; label: string; minutes: number }[];
};

export function FocusCard({ item, today, minutesToday, streak, week }: Props) {
  const { run, busy, error } = useAction();
  const raw = useSyncExternalStore(subscribe, readTimer, () => null);
  const timer = useMemo(() => parseTimer(raw, today), [raw, today]);
  const [now, setNow] = useState(0);

  const running = timer.startedAt !== null;
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [running]);

  const elapsed = Math.min(TOTAL, timer.elapsedMs + (timer.startedAt ? Math.max(0, now - timer.startedAt) : 0));
  const left = Math.ceil((TOTAL - elapsed) / 1000);
  const minutes = Math.round(elapsed / 60_000);
  const toggle = () => writeTimer({ day: today, elapsedMs: elapsed, startedAt: running ? null : Date.now() });
  const reset = () => writeTimer({ day: today, elapsedMs: 0, startedAt: null });
  const log = async (amount: number) => {
    if (await run(() => api("/api/learning/study", "POST", { minutes: amount, learningItemId: item?.id }))) reset();
  };

  return (
    <section aria-labelledby="focus" className="mb-10 grid overflow-hidden rounded-2xl bg-ink text-page md:grid-cols-[1fr_auto]">
      <div className="min-w-0 p-5 sm:p-6">
        <h2 id="focus" className="font-semibold opacity-80">Today&apos;s {DAILY_FOCUS_MINUTES}-minute focus</h2>
        {item ? (
          <>
            <p className="mt-2 text-2xl leading-tight font-bold text-balance break-words">
              {item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{item.title}<ExternalLink size={18} className="ml-2 inline opacity-70" aria-label="(opens in a new tab)" /></a> : item.title}
            </p>
            <p className="mt-1 opacity-80">{item.track}</p>
          </>
        ) : <p className="mt-2 text-xl font-bold">Your queue is empty. Add something to learn below.</p>}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <span role="timer" className="mr-3 text-4xl font-bold tabular-nums">{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</span>
          <button onClick={toggle} disabled={left === 0} className="btn border-transparent bg-page text-ink hover:bg-page hover:opacity-90">{running ? <><Pause size={16} />Pause</> : <><Play size={16} />{elapsed ? "Resume" : "Start"}</>}</button>
          {elapsed > 0 && <button onClick={reset} className="grid size-10 place-items-center rounded-lg hover:bg-page/15" aria-label="Reset timer"><RotateCcw size={16} /></button>}
          <button disabled={busy} onClick={() => log(minutes || DAILY_FOCUS_MINUTES)} className="btn border-page/40 bg-transparent text-page hover:bg-page/15">Log {minutes || DAILY_FOCUS_MINUTES} min</button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="flex flex-col justify-between gap-5 border-t border-page/20 p-5 sm:p-6 md:w-72 md:border-t-0 md:border-l">
        <div>
          <p className="font-bold">{minutesToday} of {DAILY_FOCUS_MINUTES} min today</p>
          <p className="opacity-80">{streak > 0 ? `${streak}-day streak` : "Start a streak today"}</p>
        </div>
        <ol className="flex justify-between" aria-label="Last 7 days">
          {week.map((d) => (
            <li key={d.day} aria-label={`${d.day}: ${d.minutes} minutes`} className="grid justify-items-center gap-1.5 text-xs">
              <span className={`size-7 rounded-lg border border-page/40 ${d.minutes >= DAILY_FOCUS_MINUTES ? "bg-page" : d.minutes > 0 ? "bg-page/40" : ""}`} />
              <span className={d.day === today ? "font-bold" : "opacity-80"}>{d.label}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
