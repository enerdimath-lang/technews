"use client";

import { Play, Square } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";
import { PACES, PACE_KEYS, PLAN_WEEKS, type PaceKey } from "@/modules/growth/curriculum";

/** One topic or assignment: tick it when done. */
export function TickItem({ id, text, done, endpoint = "/api/curriculum/progress" }: { id: string; text: string; done: boolean; /** Where the tick is saved. */ endpoint?: string }) {
  const { run, busy, error } = useAction();
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 py-1.5">
        <input type="checkbox" checked={done} disabled={busy} onChange={() => run(() => api(endpoint, "PUT", { itemId: id, done: !done }))} className="mt-0.5 size-5 shrink-0 accent-accent" />
        <span className={`leading-snug break-words ${done ? "text-muted line-through" : ""}`}>{text}</span>
      </label>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

export function PaceToggle({ pace }: { pace: PaceKey }) {
  const { run, busy, error } = useAction();
  return (
    <div>
      <div role="group" aria-label="Study pace" className="flex flex-wrap gap-1.5">
        {PACE_KEYS.map((key) => (
          <button key={key} aria-pressed={pace === key} disabled={busy} onClick={() => pace !== key && run(() => api("/api/curriculum/plan", "PUT", { pace: key }))} className="min-h-9 rounded-full border border-line bg-surface px-3.5 text-sm font-medium hover:bg-sunken aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-page">
            {PACES[key].label} ({PACES[key].perDay})
          </button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Starts the 16-week plan, or moves its start day. */
export function PlanStart({ startDay, today }: { startDay: string | null; today: string }) {
  const { run, busy, error } = useAction();
  const save = (day: string) => run(() => api("/api/curriculum/plan", "PUT", { startDay: day }));
  return (
    <div>
      {startDay ? (
        <label className="flex flex-wrap items-center gap-2 text-sm text-muted">Plan started on
          <input type="date" value={startDay} max={today} disabled={busy} onChange={(e) => e.target.value && save(e.target.value)} className="field w-auto py-1" />
        </label>
      ) : (
        <button onClick={() => save(today)} disabled={busy} className="btn btn-primary"><Play size={16} />Start the {PLAN_WEEKS}-week plan today</button>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

// One study timer runs at a time. It is kept in localStorage so a reload or a tab switch does not lose it.
const TIMER_KEY = "command-center.study-timer";
const listeners = new Set<() => void>();
let cached: string | null | undefined;
const readTimer = () => {
  if (cached === undefined) {
    try { cached = window.localStorage.getItem(TIMER_KEY); } catch { cached = null; }
  }
  return cached;
};
function writeTimer(value: string | null) {
  cached = value;
  try {
    if (value) window.localStorage.setItem(TIMER_KEY, value);
    else window.localStorage.removeItem(TIMER_KEY);
  } catch { /* Private browsing: the timer still runs until the page is closed. */ }
  listeners.forEach((listener) => listener());
}
function subscribeTimer(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== TIMER_KEY) return;
    cached = event.newValue;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
function parseTimer(raw: string | null): { moduleId: string; startedAt: number } | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { moduleId?: unknown; startedAt?: unknown };
    return typeof value.moduleId === "string" && typeof value.startedAt === "number" ? { moduleId: value.moduleId, startedAt: value.startedAt } : null;
  } catch {
    return null;
  }
}
const MAX_SESSION_MINUTES = 600;
const clock = (ms: number) => {
  const total = Math.floor(ms / 1000);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s).padStart(2, "0")}`;
};

/** Start it when you sit down, stop it when you get up: the minutes are saved against this module. */
export function StudyTimer({ moduleId }: { moduleId: string }) {
  const { run, busy, error } = useAction();
  const raw = useSyncExternalStore(subscribeTimer, readTimer, () => null);
  const running = parseTimer(raw);
  const mine = running?.moduleId === moduleId;
  const [now, setNow] = useState(0);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!mine) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [mine]);

  const start = () => {
    setNote(null);
    writeTimer(JSON.stringify({ moduleId, startedAt: Date.now() }));
  };
  const stop = async () => {
    if (!running) return;
    const minutes = Math.min(MAX_SESSION_MINUTES, Math.round((Date.now() - running.startedAt) / 60_000));
    writeTimer(null);
    if (minutes < 1) return setNote("Under a minute, so nothing was logged.");
    const saved = await run(() => api("/api/curriculum/study", "POST", { moduleId, minutes }));
    // Not saved: put the timer back so the minutes are not lost.
    if (saved) setNote(`Logged ${minutes} min.`);
    else writeTimer(raw);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {mine ? (
          <>
            <button onClick={stop} disabled={busy} className="btn border-red text-red"><Square size={15} />Stop and log</button>
            <span role="timer" aria-label="Study time" className="text-lg font-bold tabular-nums">{clock(now ? Math.max(0, now - running.startedAt) : 0)}</span>
          </>
        ) : (
          <button onClick={start} disabled={busy || Boolean(running)} title={running ? "The timer is running on another module. Stop it there first." : undefined} className="btn"><Play size={15} />{running ? "Timer running elsewhere" : "Start study timer"}</button>
        )}
        {note && <span role="status" className="text-sm text-muted">{note}</span>}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
