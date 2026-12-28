import { useQuery } from '@tanstack/react-query';
import { api, useAction, type InboxRow, type Scheduler } from '../api.ts';
import { Button, Card, Pill, when, who, type Tone } from '../ui.tsx';

const KIND: Record<InboxRow['kind'], [Tone, string]> = { REPLY: ['ok', 'Reply'], OPT_OUT: ['warn', 'Said no'], AUTO: ['dim', 'Automatic'], BOUNCE: ['bad', 'Bounced'] };

export function InboxCard({ inbox }: { inbox: Scheduler['inbox'] }) {
  const rows = useQuery({ queryKey: ['inbox'], queryFn: () => api<InboxRow[]>('/outbound/inbox'), refetchInterval: 15_000 });
  const check = useAction(() => api('/outbound/inbox/check', { method: 'POST' }), 'Inbox checked');
  const pill: [Tone, string] = !inbox.configured ? ['warn', 'Not set up'] : inbox.error ? ['bad', 'Not working'] : ['ok', 'On'];
  return <Card title="Reply detection" action={<Pill tone={pill[0]}>{pill[1]}</Pill>}>
    {!inbox.configured ? <p className="text-dim">Set IMAP_HOST, IMAP_USER and IMAP_PASS in .env for the mailbox replies arrive in, then restart. Until then, mark replies yourself or follow-ups will still go out.</p> : <>
      {inbox.error && <p role="alert" className="mb-3 text-bad">{inbox.error}. Follow-ups are on hold until the inbox can be read.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-dim">Checked every 5 minutes{inbox.checkedAt ? `, last at ${when(inbox.checkedAt)}` : ''}. A reply stops all follow-ups to that company. Out-of-office answers don't.</p>
        <Button disabled={check.isPending} onClick={() => check.mutate()}>{check.isPending ? 'Checking...' : 'Check now'}</Button>
      </div></>}
    {!!rows.data?.length && <ul className="mt-3 divide-y divide-line">{rows.data.map((m, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-3 py-2">
      <Pill tone={KIND[m.kind][0]}>{KIND[m.kind][1]}</Pill><span>{who(m)}, {m.company}</span><span className="flex-1 text-dim">{m.subject}</span><span className="font-mono text-xs text-dim">{when(m.received_at)}</span></li>)}</ul>}
  </Card>;
}
