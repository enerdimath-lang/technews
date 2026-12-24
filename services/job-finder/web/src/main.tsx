import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import './index.css';
import { api } from './api.ts';
import { Toasts, toast } from './ui.tsx';
import { chime, goalSeconds, stop, useTimer } from './timer.ts';
import { Today } from './views/Today.tsx';
import { Jobs } from './views/Jobs.tsx';
import { Universe } from './views/Universe.tsx';
import { LinkedIn } from './views/LinkedIn.tsx';
import { SchedulerView } from './views/SchedulerView.tsx';
import { Learning } from './views/Learning.tsx';

// The four everyday tabs. `short` is the label on a phone's bottom bar.
const TABS = { today: ['Today', 'Today', Today], jobs: ['Jobs', 'Jobs', Jobs], companies: ['Companies & Outreach', 'Outreach', Universe], learning: ['Daily Learning', 'Learn', Learning] } as const;
// Everything else lives under "More": two outreach tools here, and the older job-board pages.
const TOOLS = { linkedin: ['LinkedIn queue', LinkedIn], email: ['Email scheduler', SchedulerView] } as const;
const PAGES: [string, string][] = [['Full job board', '/jobs.html'], ['Applications', '/applications.html'], ['Daily apply queue', '/queue.html'], ['Directory', '/directory.html'],
  ['Tracked companies', '/companies.html'], ['Target roles', '/roles.html'], ['Hunt', '/hunt.html'], ['Referral hunt', '/referral.html'], ['Insights', '/insights.html'], ['Profile & resume', '/profile.html']];
const VIEWS = { ...Object.fromEntries(Object.entries(TABS).map(([k, v]) => [k, [v[0], v[2]]])), ...TOOLS } as Record<string, readonly [string, () => React.JSX.Element | null]>;
const current = () => { const h = location.hash.slice(1); return h in VIEWS ? h : 'today'; };

/** Ends a study session the moment its time is up, whichever tab is open. */
function TimerWatcher() {
  const { run } = useTimer();
  const qc = useQueryClient();
  useEffect(() => {
    if (!run) return;
    const check = () => {
      if (run.base + (Date.now() - run.startedAt) / 1000 < goalSeconds()) return;
      const done = stop();
      if (!done) return;
      chime();
      toast('Session complete. Lesson marked done.');
      void api(`/learning/${done.id}`, { method: 'PATCH', body: { completed: true, seconds_spent: done.seconds } }).catch(e => toast(e.message, true)).finally(() => qc.invalidateQueries());
    };
    check();
    const t = setInterval(check, 1000);
    return () => clearInterval(t);
  }, [run, qc]);
  return null;
}

function More({ view }: { view: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) ref.current?.removeAttribute('open'); };
    addEventListener('click', away); addEventListener('keydown', away);
    return () => { removeEventListener('click', away); removeEventListener('keydown', away); };
  }, []);
  const item = 'block rounded px-3 py-2 hover:bg-raised';
  return <details ref={ref} className="relative">
    <summary className={`cursor-pointer list-none whitespace-nowrap rounded-md px-3 py-1.5 [&::-webkit-details-marker]:hidden ${view in TOOLS ? 'bg-raised font-semibold' : 'text-dim hover:text-ink'}`}>More ▾</summary>
    <div className="absolute right-0 z-30 mt-2 max-h-[70vh] w-56 overflow-y-auto rounded-lg border border-line bg-card p-1.5 shadow-xl" onClick={() => ref.current?.removeAttribute('open')}>
      {Object.entries(TOOLS).map(([k, [label]]) => <a key={k} href={`#${k}`} className={item}>{label}</a>)}
      <div className="my-1 border-t border-line" />
      {PAGES.map(([label, href]) => <a key={href} href={href} className={item}>{label}</a>)}
    </div>
  </details>;
}

function App() {
  const [view, setView] = useState(current);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  useEffect(() => { const f = () => { setView(current()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next; localStorage.setItem('theme', next); setTheme(next);
  };
  const [title, Page] = VIEWS[view]!;
  return <>
    <header className="sticky top-0 z-20 border-b border-line bg-card">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5">
        <a href="#today" className="font-bold">Career OS</a>
        <nav aria-label="Main" className="hidden flex-1 gap-1 md:flex">
          {Object.entries(TABS).map(([k, [label]]) => <a key={k} href={`#${k}`} aria-current={view === k ? 'page' : undefined}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 ${view === k ? 'bg-raised font-semibold' : 'text-dim hover:text-ink'}`}>{label}</a>)}
        </nav>
        <span className="flex-1 md:hidden" />
        <More view={view} />
        <button type="button" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} className="rounded-md px-2 py-1.5 text-dim hover:text-ink">{theme === 'dark' ? 'Light' : 'Dark'}</button>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 md:pb-10"><h1 className="sr-only">{title}</h1><Page /></main>
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      {Object.entries(TABS).map(([k, [, short]]) => <a key={k} href={`#${k}`} aria-current={view === k ? 'page' : undefined}
        className={`py-3 text-center text-xs ${view === k ? 'font-bold text-ok' : 'text-dim'}`}>{short}</a>)}
    </nav>
    <TimerWatcher />
    <Toasts />
  </>;
}

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 2000 } } });
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><App /></QueryClientProvider></StrictMode>);
