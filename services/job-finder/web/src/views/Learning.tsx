import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, useAction, type Lesson, type Track } from '../api.ts';
import { Button, LinkButton, Loading, Pill, toast, type Tone } from '../ui.tsx';
import { clock, elapsed, goalSeconds, setMinutes, start, stop, useTimer } from '../timer.ts';
import { TRACK_NAME } from './Today.tsx';

const TONE: Record<Track, Tone> = { FDE_AI_Systems: 'ai', SEO_Marketing: 'warn', KumoMTA_Infra: 'ok', CRM_Data_Pipelines: 'dim' };
const H = ({ children }: { children: React.ReactNode }) => <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-dim">{children}</h4>;

/** Reads the notes aloud with the browser's own voice. Free, and works with the screen on. */
function Listen({ l }: { l: Lesson }) {
  const [on, setOn] = useState(false);
  useEffect(() => () => speechSynthesis?.cancel(), []);
  if (!('speechSynthesis' in window) || !l.summary_notes.length) return null;
  const toggle = () => {
    speechSynthesis.cancel();
    if (on) return setOn(false);
    const say = new SpeechSynthesisUtterance([`${TRACK_NAME[l.track]}. ${l.topic_title}.`, ...l.summary_notes.map((s, i) => `Note ${i + 1}. ${s}`), `Now say it yourself. ${l.english_pitch_prompt}`].join(' '));
    say.lang = 'en-US'; say.rate = 0.92;
    say.voice = speechSynthesis.getVoices().find(v => /^en[-_](US|GB|IN)/i.test(v.lang) && v.localService) ?? null;
    say.onend = say.onerror = () => setOn(false);
    speechSynthesis.speak(say); setOn(true);
  };
  return <Button kind={on ? 'ai' : 'plain'} aria-pressed={on} onClick={toggle}>{on ? 'Stop reading' : 'Listen to notes'}</Button>;
}

/** 60-second timer for saying the answer out loud. */
function SpeakTimer() {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => { if (left === null) return; if (left === 0) { toast('Time. Did you finish your point?'); setLeft(null); return; } const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return <Button onClick={() => setLeft(left === null ? 60 : null)}>{left === null ? 'Start 60 seconds' : <span className="font-mono">{left}s, stop</span>}</Button>;
}

function Quiz({ l, picked, pick }: { l: Lesson; picked: number | null; pick: (i: number) => void }) {
  const q = l.quiz;
  if (!q) return null;
  return <div><H>Quick check</H><p className="mb-2">{q.q}</p>
    <div className="grid gap-1.5">{q.options.map((o, i) => {
      const shown = picked !== null, right = i === q.answer;
      return <button type="button" key={i} disabled={shown} onClick={() => pick(i)}
        className={`rounded-md border px-3 py-2 text-left ${!shown ? 'border-line bg-raised hover:border-dim' : right ? 'border-ok bg-ok/10' : i === picked ? 'border-bad bg-bad/10' : 'border-line opacity-60'}`}>{o}</button>;
    })}</div>
    {picked !== null && <p className={`mt-2 ${picked === q.answer ? 'text-ok' : 'text-warn'}`} role="status">{picked === q.answer ? 'Right. ' : 'Not quite. '}<span className="text-ink">{q.why}</span></p>}
  </div>;
}

function LessonCard({ l }: { l: Lesson }) {
  const [notes, setNotes] = useState(l.user_notes);
  const [picked, pick] = useState<number | null>(null);
  const latest = useRef({ notes, saved: l.user_notes });
  latest.current = { notes, saved: l.user_notes };
  const save = useAction((b: Partial<Lesson>) => api(`/learning/${l.id}`, { method: 'PATCH', body: b }));
  const flush = () => { if (latest.current.notes !== latest.current.saved) save.mutate({ user_notes: latest.current.notes }); };
  // Save a second after typing stops, and again if the day changes mid-sentence.
  useEffect(() => { const t = setTimeout(flush, 1000); return () => clearTimeout(t); }, [notes]);
  useEffect(() => () => flush(), []);

  const { run, minutes } = useTimer();
  const live = run?.id === l.id;
  const [, tick] = useState(0);
  useEffect(() => { if (!live) return; const i = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(i); }, [live]);
  // While it runs, the time studied is saved every half minute, so closing the tab loses little.
  useEffect(() => { if (!live) return; const i = setInterval(() => void api(`/learning/${l.id}`, { method: 'PATCH', body: { seconds_spent: elapsed(l) } }).catch(() => {}), 30_000); return () => clearInterval(i); }, [live]);
  const spent = elapsed(l), left = goalSeconds() - spent;
  const pause = () => { const s = stop(); if (s) save.mutate({ seconds_spent: s.seconds }); };
  const begin = () => { const other = stop(); if (other) void api(`/learning/${other.id}`, { method: 'PATCH', body: { seconds_spent: other.seconds } }).catch(() => {}); start(l); };
  const reset = () => { if (live) stop(); save.mutate({ seconds_spent: 0 }); };
  const needsQuiz = !l.completed && !!l.quiz && picked === null;

  return <article className={`flex w-full min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5 ${l.completed ? 'border-ok/60' : live ? 'border-ai/70' : 'border-line'}`}>
    <div className="flex items-center justify-between gap-2"><Pill tone={TONE[l.track]}>{TRACK_NAME[l.track]}</Pill><span className="font-mono text-xs text-dim">{l.completed ? 'Done' : '1 hour'}</span></div>
    <h3 className="text-base font-semibold leading-snug">{l.topic_title}</h3>

    <div className="rounded-md border border-line bg-raised p-3">
      <div className="flex items-center justify-between gap-3">
        <span className={`font-mono text-3xl font-semibold tabular-nums ${live ? 'text-ai' : left <= 0 ? 'text-ok' : ''}`} role="timer" aria-label="Time left">{clock(left)}</span>
        <span className="text-right text-xs text-dim">{Math.floor(spent / 60)} min studied<br />
          <button type="button" className="underline" disabled={live} title={live ? 'Pause first' : undefined} onClick={() => setMinutes(minutes === 60 ? 25 : 60)}>{minutes}-minute session, change</button></span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {live ? <Button kind="ai" onClick={pause}>Pause</Button> : <Button kind="primary" disabled={left <= 0} onClick={begin}>{spent ? 'Resume' : `Start ${minutes}m`}</Button>}
        <Button disabled={!spent || save.isPending} onClick={reset}>Reset</Button>
        <Listen l={l} />
      </div>
    </div>

    {l.summary_notes.length > 0 && <div><H>Five things to remember</H>
      <ol className="list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed">{l.summary_notes.map((s, i) => <li key={i}>{s}</li>)}</ol></div>}
    <div className="flex flex-wrap gap-2"><LinkButton href={l.doc_url}>Official docs</LinkButton>{l.video_url && <LinkButton href={l.video_url}>YouTube tutorials</LinkButton>}</div>
    <div><H>Build this hour</H><p>{l.practical_task}</p></div>
    <Quiz l={l} picked={picked} pick={pick} />
    <div><H>Say it in English, 60 seconds</H><p className="mb-2">{l.english_pitch_prompt}</p><SpeakTimer /></div>
    <label className="flex flex-1 flex-col"><span className="mb-1 text-xs text-dim">Your notes {notes !== l.user_notes ? '(saving…)' : notes ? '(saved)' : ''}</span>
      <textarea className="field min-h-24 flex-1" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Write your answer or script here. It saves by itself." /></label>
    <Button kind={l.completed ? 'plain' : 'primary'} disabled={save.isPending || needsQuiz} title={needsQuiz ? 'Answer the quick check first' : undefined}
      onClick={() => { const s = live ? stop() : null; save.mutate({ completed: !l.completed, user_notes: notes, ...(s && { seconds_spent: s.seconds }) }); }}>
      {l.completed ? 'Done. Mark as not done' : needsQuiz ? 'Answer the quick check to finish' : 'Mark done'}</Button>
  </article>;
}

export function Learning() {
  const { data, error } = useQuery({ queryKey: ['learning'], queryFn: () => api<{ currentDay: number; tracks: Track[]; items: Lesson[] }>('/learning') });
  const [picked, setDay] = useState<number | null>(null);
  const [tab, setTab] = useState<Track | null>(null);
  const { run } = useTimer();
  // Pin the opening day so finishing its last lesson doesn't jump the page ahead.
  useEffect(() => { if (data && picked === null) setDay(data.items.find(i => i.id === run?.id)?.day_number ?? data.currentDay); }, [data, picked]);
  if (!data) return <Loading error={error} />;
  const day = picked ?? data.currentDay;
  const active = data.items.filter(i => data.tracks.includes(i.track));
  const today = active.filter(i => i.day_number === day);
  const shown = tab ?? today.find(l => l.id === run?.id)?.track ?? today.find(l => !l.completed)?.track ?? data.tracks[0]!;
  const older = data.items.filter(i => !data.tracks.includes(i.track));
  return <div className="grid grid-cols-1 gap-4">
    <div className="min-w-0"><div className="mb-2 flex items-baseline justify-between"><h2 className="text-lg font-bold">Day {day} <span className="text-sm font-normal text-dim">three tracks, one hour each</span></h2>
      <span className="font-mono text-xs text-dim">{active.filter(i => i.completed).length}/{active.length} lessons</span></div>
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-[repeat(30,minmax(0,1fr))] lg:px-0">{Array.from({ length: 30 }, (_, i) => i + 1).map(n => {
        const done = active.filter(i => i.day_number === n && i.completed).length;
        return <button type="button" key={n} aria-pressed={n === day} aria-label={`Day ${n}, ${done} of 3 done`} onClick={() => { setDay(n); setTab(null); }}
          className={`min-w-9 shrink-0 rounded border py-1.5 font-mono text-xs ${n === day ? 'border-ink bg-raised font-bold' : done === 3 ? 'border-ok/50 bg-ok/15 text-ok' : done ? 'border-warn/50 text-warn' : 'border-line text-dim hover:border-dim'}`}>{n}</button>;
      })}</div></div>
    {/* A phone shows one card at a time; a laptop shows the three side by side. */}
    <div role="tablist" aria-label="Track" className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-card p-1 lg:hidden">{today.map(l =>
      <button type="button" role="tab" key={l.id} aria-selected={l.track === shown} onClick={() => setTab(l.track)}
        className={`rounded-md px-1 py-2 text-xs ${l.track === shown ? 'bg-raised font-bold' : 'text-dim'}`}>{l.completed ? '✓ ' : run?.id === l.id ? '● ' : ''}{TRACK_NAME[l.track]}</button>)}</div>
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">{today.map(l => <div key={l.id} className={`min-w-0 ${l.track === shown ? 'flex' : 'hidden'} lg:flex`}><LessonCard l={l} /></div>)}</div>
    {older.length > 0 && <details className="rounded-lg border border-line bg-card p-4"><summary className="cursor-pointer font-semibold">Earlier lessons with your notes ({older.length})</summary>
      <ul className="mt-3 divide-y divide-line">{older.map(l => <li key={l.id} className="py-2"><span className="font-semibold">Day {l.day_number}: {l.topic_title}</span>{l.completed && <span className="text-ok"> · done</span>}
        {l.user_notes && <p className="whitespace-pre-wrap text-dim">{l.user_notes}</p>}</li>)}</ul></details>}
  </div>;
}
