import { api, useAction, type Unconfirmed } from '../api.ts';
import { Button, Card, Pill, STEP, when, who } from '../ui.tsx';

/** Emails the mail server may or may not have accepted. Only a person can settle these. */
export function UnconfirmedCard({ rows, paused }: { rows: Unconfirmed[]; paused: boolean }) {
  const sent = useAction((id: string) => api(`/outbound/logs/${id}/mark-sent`, { method: 'POST' }), 'Marked as sent. Follow-ups will continue.');
  const again = useAction((id: string) => api(`/outbound/logs/${id}/send-again`, { method: 'POST' }),
    paused ? 'Queued to send again once you turn sending on' : 'Queued to send again');
  if (!rows.length) return null;
  const busy = sent.isPending || again.isPending;
  const resend = (r: Unconfirmed) => {
    if (confirm(`Send this email to ${r.email} again? If the first one did arrive, they will get it twice.`)) again.mutate(r.id);
  };
  return <Card title="Unconfirmed emails" action={<Pill tone="warn">{rows.length}</Pill>}>
    <p className="text-dim">The connection dropped while these were being sent, so they may or may not have arrived. Check your mail server's log or Sent folder. Nothing more goes to these people until you choose.</p>
    <ul className="mt-3 divide-y divide-line">{rows.map(r => <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p>{who(r)}, {r.company} <span className="break-all font-mono text-xs text-dim">{r.email}</span></p>
        <p className="text-xs text-dim">{STEP[r.step]}, {when(r.executed_at)}{r.smtp_response && `. ${r.smtp_response}`}</p>
      </div>
      <div className="flex gap-2">
        <Button kind="primary" disabled={busy} aria-label={`Mark as sent: ${r.email}`} onClick={() => sent.mutate(r.id)}>Mark as Sent</Button>
        <Button disabled={busy} aria-label={`Send again: ${r.email}`} onClick={() => resend(r)}>Send Again</Button>
      </div></li>)}</ul>
  </Card>;
}
