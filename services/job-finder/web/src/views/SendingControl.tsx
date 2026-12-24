import { api, useAction, type Scheduler } from '../api.ts';
import { Button, Card, Pill } from '../ui.tsx';

export function SendingControl({ s }: { s: Scheduler }) {
  const pause = useAction(() => api('/outbound/scheduler/pause', { method: 'POST' }), 'Sending paused');
  const resume = useAction(() => api('/outbound/scheduler/resume', { method: 'POST' }), 'Sending is on');
  const pct = s.bounce.rate * 100, max = s.maxBounceRate * 100;
  const over = pct > max;
  return <Card title="Sending" action={<Pill tone={s.breaker_open ? 'bad' : s.paused ? 'warn' : 'ok'}>{s.breaker_open ? 'Stopped' : s.paused ? 'Paused' : 'On'}</Pill>}>
    <div className="flex items-baseline justify-between text-xs text-dim">
      <span>Bounce rate, last {s.bounce.sent || 0} sends</span>
      <span className={`font-mono text-sm ${over ? 'text-bad' : 'text-ok'}`}>{pct.toFixed(1)}% <span className="text-dim">limit {max}%</span></span>
    </div>
    <div className="relative mt-2 h-2 rounded bg-raised" role="meter" aria-label="Bounce rate" aria-valuemin={0} aria-valuemax={max * 2} aria-valuenow={Math.min(pct, max * 2)}>
      <div className={`h-full rounded ${over ? 'bg-bad-fill' : 'bg-ok-fill'}`} style={{ width: `${Math.min(100, pct / max * 50)}%` }} />
      <div className="absolute -inset-y-1 left-1/2 w-px bg-dim" />
    </div>
    {s.paused && s.pause_reason && <p className="mt-4">{s.pause_reason}</p>}
    {s.blockers.length > 0 && <div className="mt-4"><p className="text-warn">Fix these before turning sending on:</p>
      <ul className="mt-1 list-disc pl-5 text-dim">{s.blockers.map(b => <li key={b}>{b}</li>)}</ul></div>}
    <div className="mt-4">{s.paused
      ? <Button kind="primary" disabled={s.blockers.length > 0 || resume.isPending} onClick={() => resume.mutate()}>{s.breaker_open ? 'Reset and resume' : 'Turn sending on'}</Button>
      : <Button kind="danger" disabled={pause.isPending} onClick={() => pause.mutate()}>Pause sending</Button>}</div>
  </Card>;
}
