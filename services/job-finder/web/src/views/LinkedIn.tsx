import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, useAction, type Contact } from '../api.ts';
import { Button, Empty, Loading, Pill, SIGNAL, copy, toast, who } from '../ui.tsx';

type Item = Contact & { company: string; domain: string; buying_signal: string | null; open_url: string; exact_profile: boolean };
interface Queue { limit: number; connects: { done: number; items: Item[] }; dms: { done: number; items: Item[] } }

function Task({ item, channel }: { item: Item; channel: 'LINKEDIN_CONNECT' | 'LINKEDIN_DM' }) {
  const [opened, setOpened] = useState(false);
  const text = (channel === 'LINKEDIN_CONNECT' ? item.ai_linkedin_note : item.ai_followup_dm) ?? '';
  const sent = useAction(() => api(`/linkedin/${item.id}/sent`, { body: { channel } }), channel === 'LINKEDIN_CONNECT' ? 'Marked sent. Follow-up due in 3 days.' : 'Marked sent');
  const snooze = useAction(() => api(`/linkedin/${item.id}/snooze`, { method: 'POST' }), 'Will ask again in 3 days');
  const go = () => {
    // Open first: browsers block a new tab once an await has passed.
    window.open(item.open_url, '_blank', 'noopener');
    setOpened(true);
    void copy(text).then(ok => ok ? toast('Copied. Paste it on LinkedIn.') : toast('Could not copy. Select the text and copy it by hand.', true));
  };
  const sig = item.buying_signal ? SIGNAL[item.buying_signal] : null;
  return <li className="rounded-lg border border-line bg-card p-4">
    <div className="flex items-start justify-between gap-3"><div><div className="font-semibold">{who(item)}</div><div className="text-xs text-dim">{[item.role_title, item.company].filter(Boolean).join(', ')}</div></div>{sig && <Pill tone={sig[1]}>{sig[0]}</Pill>}</div>
    <p className="my-3 whitespace-pre-wrap rounded-md bg-raised p-3">{text}</p>
    {!item.exact_profile && <p className="mb-3 text-xs text-warn">No profile link saved, so this opens a LinkedIn search. Check it's the right person.</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Button kind={opened ? 'plain' : 'primary'} onClick={go}>{channel === 'LINKEDIN_CONNECT' ? 'Copy note & open LinkedIn' : 'Copy message & open LinkedIn'}</Button>
      <Button kind={opened ? 'primary' : 'plain'} disabled={sent.isPending} onClick={() => sent.mutate()}>Mark sent</Button>
      {channel === 'LINKEDIN_DM' && <Button disabled={snooze.isPending} onClick={() => snooze.mutate()}>Not connected yet</Button>}
      <span className="ml-auto font-mono text-xs text-dim">{text.length}{channel === 'LINKEDIN_CONNECT' && '/280'}</span>
    </div>
  </li>;
}

export function LinkedIn() {
  const { data: q, error } = useQuery({ queryKey: ['linkedin'], queryFn: () => api<Queue>('/linkedin/daily-queue') });
  if (!q) return <Loading error={error} />;
  const col = (title: string, d: Queue['connects'], channel: 'LINKEDIN_CONNECT' | 'LINKEDIN_DM', empty: string) => <section>
    <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">{title}</h2><span className="font-mono text-ok">{d.done}<span className="text-dim">/{q.limit} sent today</span></span></div>
    <div className="mb-4 h-1.5 rounded bg-raised"><div className="h-full rounded bg-ok-fill" style={{ width: `${Math.min(100, d.done / q.limit * 100)}%` }} /></div>
    {d.items.length ? <ul className="grid gap-3">{d.items.map(i => <Task key={i.id} item={i} channel={channel} />)}</ul> : <Empty>{d.done >= q.limit ? 'Done for today.' : empty}</Empty>}
  </section>;
  return <div className="grid gap-8 lg:grid-cols-2">
    {col('Connection requests', q.connects, 'LINKEDIN_CONNECT', 'No contacts waiting. Import a CSV or search for companies.')}
    {col('Follow-up messages', q.dms, 'LINKEDIN_DM', 'Nothing due. Messages appear 3 days after you send a connection request.')}
  </div>;
}
