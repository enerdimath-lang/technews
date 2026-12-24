import type React from 'react';
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

export type Tone = 'ok' | 'ai' | 'warn' | 'bad' | 'dim';
const TEXT: Record<Tone, string> = { ok: 'text-ok', ai: 'text-ai', warn: 'text-warn', bad: 'text-bad', dim: 'text-dim' };
const PILL: Record<Tone, string> = {
  ok: 'text-ok border-ok/40 bg-ok/10', ai: 'text-ai border-ai/40 bg-ai/10', warn: 'text-warn border-warn/40 bg-warn/10',
  bad: 'text-bad border-bad/40 bg-bad/10', dim: 'text-dim border-line bg-raised'
};

export const Pill = ({ tone = 'dim', title, children }: { tone?: Tone; title?: string; children: ReactNode }) =>
  <span title={title} className={`inline-block whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[11px] ${PILL[tone]}`}>{children}</span>;

export const Card = ({ title, action, className = '', children }: { title?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) =>
  <section className={`rounded-lg border border-line bg-card p-5 ${className}`}>
    {(title || action) && <div className="mb-4 flex flex-wrap items-center justify-between gap-2">{title && <h2 className="font-semibold">{title}</h2>}{action}</div>}
    {children}
  </section>;

const BTN = {
  primary: 'bg-ok-fill text-[#04130d] font-semibold hover:brightness-110 border border-transparent',
  ai: 'bg-ai-fill text-white font-semibold hover:brightness-110 border border-transparent',
  plain: 'border border-line bg-raised text-ink hover:border-dim',
  danger: 'border border-bad/50 text-bad hover:bg-bad/10'
};
export const Button = ({ kind = 'plain', className = '', ...p }: { kind?: keyof typeof BTN } & ButtonHTMLAttributes<HTMLButtonElement>) =>
  <button type="button" {...p} className={`rounded-md px-3 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${BTN[kind]} ${className}`} />;
/** A link that looks like a button, for anything that opens another site. */
export const LinkButton = ({ kind = 'plain', className = '', ...p }: { kind?: keyof typeof BTN } & React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
  <a target="_blank" rel="noreferrer" {...p} className={`inline-block rounded-md px-3 py-2 text-center text-sm transition ${BTN[kind]} ${className}`} />;

export const Stat = ({ label, value, of, tone = 'dim', hint }: { label: string; value: ReactNode; of?: ReactNode; tone?: Tone; hint?: string }) =>
  <div className="rounded-lg border border-line bg-card p-4">
    <div className="text-xs text-dim">{label}</div>
    <div className={`mt-1 font-mono text-2xl font-semibold ${tone === 'dim' ? '' : TEXT[tone]}`}>{value}{of !== undefined && <span className="text-base text-dim">/{of}</span>}</div>
    {hint && <div className="mt-1 text-xs text-dim">{hint}</div>}
  </div>;

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-8 text-center text-dim">{children}</p>;
export const Loading = ({ error }: { error?: Error | null }) => <p role={error ? 'alert' : 'status'} className={`py-10 text-center ${error ? 'text-bad' : 'text-dim'}`}>{error ? error.message : 'Loading…'}</p>;

let push: (t: { msg: string; bad: boolean }) => void = () => {};
export const toast = (msg: string, bad = false) => push({ msg, bad });
export function Toasts() {
  const [t, set] = useState<{ msg: string; bad: boolean } | null>(null);
  useEffect(() => { push = set; }, []);
  useEffect(() => { if (t) { const x = setTimeout(() => set(null), t.bad ? 7000 : 3000); return () => clearTimeout(x); } }, [t]);
  return <div aria-live="polite" className="fixed bottom-20 left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 md:bottom-5">
    {t && <div className={`max-w-md rounded-md border bg-card px-4 py-2.5 shadow-lg ${t.bad ? 'border-bad text-bad' : 'border-ok text-ink'}`}>{t.msg}</div>}
  </div>;
}

/** navigator.clipboard only exists on https or localhost, so keep a fallback. */
export async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const el = document.createElement('textarea');
  el.value = text; el.style.position = 'fixed'; el.style.opacity = '0';
  document.body.append(el); el.select();
  const ok = document.execCommand('copy');
  el.remove();
  return ok;
}

export const who = (c: { full_name: string | null; handle: string | null; role_title?: string | null }) =>
  c.full_name || (c.handle ? `@${c.handle}` : c.role_title === 'General inbox' ? 'Team inbox' : 'Founder (name not found yet)');

/** Gmail's compose window, filled in. Nothing is sent until you press Send there. */
export const gmailUrl = (to: string, subject: string, body: string) =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
/** Open first, then copy: browsers block a new tab once an await has passed. */
export function openAndCopy(url: string, text: string, done: string) {
  window.open(url, '_blank', 'noopener');
  void copy(text).then(ok => ok ? toast(done) : toast('Could not copy. Select the text and copy it by hand.', true));
}
export const copyText = (text: string, done: string) => void copy(text).then(ok => ok ? toast(done) : toast('Could not copy. Select the text and copy it by hand.', true));
export const ago = (iso: string) => { const d = Math.floor((Date.now() - Date.parse(iso)) / 86400_000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };

export const Meter = ({ label, value, of, href }: { label: string; value: number; of: number; href?: string }) => {
  const done = value >= of;
  const body = <><span className="flex items-baseline justify-between gap-2"><span className="text-dim">{label}</span>
    <span className={`font-mono font-semibold ${done ? 'text-ok' : ''}`}>{value}<span className="text-dim">/{of}</span></span></span>
    <span className="mt-1.5 block h-1.5 rounded bg-raised" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={Math.min(value, of)}>
      <span className="block h-full rounded bg-ok-fill" style={{ width: `${Math.min(100, value / of * 100)}%` }} /></span></>;
  return href ? <a href={href} className="block rounded-md p-2 hover:bg-raised">{body}</a> : <div className="p-2">{body}</div>;
};
export const words = (s: string) => { const t = s.replace(/_/g, ' ').toLowerCase(); return t[0]!.toUpperCase() + t.slice(1); };
export const SIGNAL: Record<string, [string, Tone]> = {
  Missing_DMARC: ['No DMARC', 'warn'], No_SPF: ['No SPF', 'warn'], Recent_Launch: ['Recent launch', 'ai'],
  Hiring_Infra: ['Hiring now', 'ok'], Agency_Partner: ['Agency', 'ai']
};
export const STEP: Record<string, string> = { INITIAL: 'First email', FOLLOWUP_DAY3: 'Day-3 follow-up', FOLLOWUP_DAY7: 'Day-7 follow-up' };
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function Countdown({ to }: { to: string }) {
  const [now, set] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((Date.parse(to) - now) / 1000));
  if (!s) return <>any moment</>;
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  return <>{d ? `${d}d ${h}h ${m}m` : `${h ? `${h}h ` : ''}${m}m ${String(s % 60).padStart(2, '0')}s`}</>;
}
