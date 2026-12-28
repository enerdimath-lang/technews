import { useSyncExternalStore } from 'react';

/**
 * The study timer. One lesson runs at a time. The start time is kept in
 * localStorage, so a reload or a phone that locks its screen does not lose it:
 * elapsed time is always worked out from the clock, never counted in ticks.
 */
interface Run { id: number; startedAt: number; base: number }
const KEY = 'os-timer', GOAL = 'os-timer-minutes';
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: lasts for this page */ } };

let run: Run | null = read<Run | null>(KEY, null);
let minutes: number = read(GOAL, 60);
let snap = { run, minutes };
const subs = new Set<() => void>();
const emit = () => { snap = { run, minutes }; write(KEY, run); write(GOAL, minutes); subs.forEach(f => f()); };
addEventListener('storage', e => { if (e.key === KEY || e.key === GOAL) { run = read(KEY, null); minutes = read(GOAL, 60); snap = { run, minutes }; subs.forEach(f => f()); } });

export const useTimer = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => snap);
export const goalSeconds = () => minutes * 60;
export const setMinutes = (m: number) => { minutes = m; emit(); };
/** Seconds studied on a lesson so far, counting the run in progress. */
export const elapsed = (l: { id: number; seconds_spent: number }, now = Date.now()) =>
  run?.id === l.id ? Math.round(run.base + (now - run.startedAt) / 1000) : l.seconds_spent;
export const running = () => run;
export function start(l: { id: number; seconds_spent: number }) { unlockAudio(); run = { id: l.id, startedAt: Date.now(), base: l.seconds_spent }; emit(); }
/** Stops the clock and returns what to save, or null if nothing was running. */
export function stop(): { id: number; seconds: number } | null {
  if (!run) return null;
  const out = { id: run.id, seconds: Math.round(run.base + (Date.now() - run.startedAt) / 1000) };
  run = null; emit();
  return out;
}
export const clock = (s: number) => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0')}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

// Browsers only allow sound after a tap, so the audio context is opened on Start.
let audio: AudioContext | null = null;
function unlockAudio() { try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no sound on this device */ } }
/** Three soft rising notes. */
export function chime() {
  if (!audio) return;
  [523.25, 659.25, 783.99].forEach((hz, i) => {
    const o = audio!.createOscillator(), g = audio!.createGain(), t = audio!.currentTime + i * 0.28;
    o.type = 'sine'; o.frequency.value = hz;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(g).connect(audio!.destination); o.start(t); o.stop(t + 1);
  });
}
