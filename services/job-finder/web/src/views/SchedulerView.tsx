import { useQuery } from '@tanstack/react-query';
import { api, type LogRow, type Scheduler } from '../api.ts';
import { Card, Countdown, Empty, Loading, Pill, STEP, Stat, when, who, type Tone } from '../ui.tsx';
import { InboxCard } from './InboxCard.tsx';
import { SendingControl } from './SendingControl.tsx';
import { UnconfirmedCard } from './UnconfirmedCard.tsx';

const TONE: Record<string, [Tone, string]> = { SENT: ['ok', 'Sent'], REPLIED: ['ok', 'Replied'], DEFERRED: ['warn', 'Deferred'], BOUNCED: ['bad', 'Bounced'], FAILED: ['bad', 'Failed'], SENDING: ['warn', 'Unconfirmed'] };
const CHANNEL: Record<string, string> = { LINKEDIN_CONNECT: 'LinkedIn request', LINKEDIN_DM: 'LinkedIn message' };

export function SchedulerView() {
  const s = useQuery({ queryKey: ['scheduler'], queryFn: () => api<Scheduler>('/outbound/scheduler'), refetchInterval: 5000 });
  const logs = useQuery({ queryKey: ['logs'], queryFn: () => api<LogRow[]>('/outbound/logs'), refetchInterval: 5000 });
  if (!s.data) return <Loading error={s.error} />;
  const d = s.data;
  return <div className="grid grid-cols-1 gap-4">
    <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
      <SendingControl s={d} />
      <div className="grid content-start gap-4 sm:grid-cols-3">
        <Stat label="Next send" tone={d.paused ? 'warn' : 'ok'} value={d.paused ? 'Paused' : d.nextSendAt ? <Countdown to={d.nextSendAt} /> : 'None'} hint={d.nextSendAt ? `Earliest ${when(d.nextSendAt)} your time` : 'Queue emails from Companies'} />
        <Stat label="Sent today" value={d.sentToday} of={d.dailyCap} tone="ok" />
        <Stat label="Due in 7 days" value={d.upcomingTotal} hint="including follow-ups" />
        <p className="text-dim sm:col-span-3">Emails go out Monday to Friday, 09:00 to 11:30 in the recipient's timezone, 4 to 9 minutes apart. Follow-ups go on day 3 and day 7 unless they reply. This computer must be on with the server running.</p>
      </div>
    </div>
    <UnconfirmedCard rows={d.unconfirmed} paused={d.paused} />
    <InboxCard inbox={d.inbox} />
    <Card title="Scheduled">{!d.upcoming.length ? <Empty>Nothing scheduled.</Empty> : <div className="overflow-x-auto"><table className="w-full text-left">
      <thead className="text-xs text-dim"><tr><th className="py-2 pr-3 font-medium">Earliest, your time</th><th className="pr-3 font-medium">To</th><th className="pr-3 font-medium">Step</th><th className="font-medium">Their timezone</th></tr></thead>
      <tbody>{d.upcoming.map(u => <tr key={u.contact_id + u.step} className="border-t border-line"><td className="py-2 pr-3 font-mono text-xs">{when(u.earliest)}</td><td className="pr-3">{u.name ?? 'Unknown'}, {u.company} <span className="font-mono text-xs text-dim">{u.email}</span></td><td className="pr-3">{STEP[u.step]}</td><td className="font-mono text-xs">{u.timezone}</td></tr>)}</tbody></table></div>}</Card>
    <Card title="Activity log">{!logs.data ? <Loading error={logs.error} /> : !logs.data.length ? <Empty>No activity yet.</Empty> : <div className="overflow-x-auto"><table className="w-full text-left font-mono text-xs">
      <tbody>{logs.data.map(l => { const [tone, label] = TONE[l.delivery_status]!; return <tr key={l.id} className="border-t border-line first:border-0"><td className="whitespace-nowrap py-2 pr-3 text-dim">{when(l.executed_at)}</td><td className="pr-3"><Pill tone={tone}>{label}</Pill></td>
        <td className="whitespace-nowrap pr-3">{l.channel === 'EMAIL' ? STEP[l.action_type] : CHANNEL[l.channel]}</td><td className="pr-3">{l.channel === 'EMAIL' ? l.email : `${who(l)}, ${l.company}`}</td><td className="text-dim">{l.smtp_response}</td></tr>; })}</tbody></table></div>}</Card>
  </div>;
}
