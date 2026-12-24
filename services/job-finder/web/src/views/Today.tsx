import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, useAction, type Nudge, type Today as Data, type Track } from '../api.ts';
import { Button, Card, LinkButton, Loading, Meter, ago, gmailUrl, who } from '../ui.tsx';
import { clock, elapsed, goalSeconds, useTimer } from '../timer.ts';

export const TRACK_NAME: Record<Track, string> = { FDE_AI_Systems: 'FDE & Backend/AI', SEO_Marketing: 'SEO & Marketing', KumoMTA_Infra: 'Email Infra & CRM', CRM_Data_Pipelines: 'CRM & data (earlier)' };
interface FollowUp { job_id: number; job_title: string; company_name: string; apply_link: string; follow_up_date: string }

function NudgeRow({ n }: { n: Nudge }) {
  const [opened, setOpened] = useState(false);
  const sent = useAction(() => api(`/outbound/contacts/${n.id}/manual-sent`, { body: { step: 'BUMP' } }), 'Follow-up logged');
  const replied = useAction(() => api(`/outbound/contacts/${n.id}/replied`, { method: 'POST' }), 'Marked as replied. Well done.');
  return <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
    <div className="min-w-0 flex-1 basis-48"><div className="font-semibold">{who(n)}, {n.company}</div><div className="break-all text-xs text-dim">{n.email} · emailed {ago(n.sent_at)}</div></div>
    <div className="flex flex-wrap gap-2">
      <LinkButton kind={opened ? 'plain' : 'primary'} href={gmailUrl(n.email, n.subject, n.body)} onClick={() => setOpened(true)}>Send 2-line bump</LinkButton>
      <Button kind={opened ? 'primary' : 'plain'} disabled={sent.isPending} onClick={() => sent.mutate()}>Mark sent</Button>
      <Button disabled={replied.isPending} onClick={() => replied.mutate()}>They replied</Button>
    </div>
  </li>;
}

export function Today() {
  const { data: t, error } = useQuery({ queryKey: ['today'], queryFn: () => api<Data>('/outbound/today'), refetchInterval: 20_000 });
  const board = useQuery({ queryKey: ['board-today'], queryFn: () => api<{ followUps: FollowUp[] }>('/insights/today'), staleTime: 60_000 });
  const done = useAction((id: number) => api(`/applications/${id}`, { method: 'PATCH', body: { follow_up_date: null } }), 'Follow-up cleared');
  const { run } = useTimer();
  const [, tick] = useState(0);
  useEffect(() => { if (!run) return; const i = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(i); }, [run]);
  if (!t) return <Loading error={error} />;

  const next = t.learning.find(l => run?.id === l.id) ?? t.learning.find(l => !l.completed);
  const studied = t.learning.filter(l => l.completed).length;
  const launch: [string, string, string][] = [
    [`${t.emails.ready} emails ready`, 'Open in Gmail, review, send', '#companies'],
    [`${t.linkedin.ready} LinkedIn notes ready`, `${t.linkedin.followUps} follow-up messages due`, '#linkedin'],
    ['Top 5 jobs', 'Resume, hiring manager, apply', '#jobs'],
    [`Day ${t.day} of 30`, next ? TRACK_NAME[next.track] : 'All three done today', '#learning']
  ];
  return <div className="grid grid-cols-1 gap-4">
    {t.alerts.breaker && <div role="alert" className="rounded-lg border border-bad bg-bad/10 p-4 text-bad"><strong>Scheduled email sending stopped.</strong> {t.alerts.breaker}</div>}
    {t.alerts.unconfirmed > 0 && <a href="#email" className="block rounded-lg border border-warn bg-warn/10 p-4 text-warn"><strong>{t.alerts.unconfirmed === 1 ? '1 scheduled email is' : `${t.alerts.unconfirmed} scheduled emails are`} unconfirmed.</strong> Open the email scheduler to settle {t.alerts.unconfirmed === 1 ? 'it' : 'them'}.</a>}

    <section className="rounded-lg border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold">{new Date(`${t.date}T00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          <p className="text-dim">{studied}/3 lessons today · {t.streak}-day study streak</p></div>
        <a href="#learning" className="rounded-md bg-ok-fill px-4 py-2.5 font-semibold text-[#04130d] hover:brightness-110">{studied === 3 ? 'Review today' : run ? 'Back to lesson' : 'Continue now'}</a>
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-3">{t.learning.map(l => {
        const left = goalSeconds() - elapsed(l), live = run?.id === l.id;
        return <li key={l.id}><a href="#learning" className={`block rounded-md border p-3 hover:border-dim ${l.completed ? 'border-ok/50 bg-ok/10' : live ? 'border-ai/60' : 'border-line bg-raised'}`}>
          <span className="flex items-center justify-between gap-2 text-xs text-dim"><span>{TRACK_NAME[l.track]}</span>
            <span className={`font-mono ${l.completed ? 'text-ok' : live ? 'text-ai' : ''}`}>{l.completed ? 'Done' : live ? `${clock(left)} left` : l.seconds_spent ? `${Math.max(1, Math.ceil(left / 60))}m left` : 'Not started'}</span></span>
          <span className="mt-1 block font-semibold">{l.topic_title}</span></a></li>;
      })}</ul>
      <div className="mt-3 grid gap-x-4 sm:grid-cols-3">
        <Meter label="Emails sent" value={t.emails.done} of={t.emails.target} href="#companies" />
        <Meter label="LinkedIn requests" value={t.linkedin.done} of={t.linkedin.target} href="#linkedin" />
        <Meter label="Jobs applied" value={t.jobs.done} of={t.jobs.target} href="#jobs" />
      </div>
    </section>

    {t.replies.length > 0 && <Card title="Replies in the last 2 days"><ul className="divide-y divide-line">{t.replies.map(r =>
      <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2"><span className="font-semibold">{who(r)}, {r.company}</span><span className="text-dim">{ago(r.replied_at)}. Answer them first.</span></li>)}</ul></Card>}

    <Card title="Today's follow-up nudges" action={t.nudgesTotal > t.nudges.length ? <span className="font-mono text-xs text-dim">{t.nudges.length} of {t.nudgesTotal}</span> : undefined}>
      {t.nudges.length ? <ul className="divide-y divide-line">{t.nudges.map(n => <NudgeRow key={n.id} n={n} />)}</ul>
        : <p className="text-dim">Nothing to chase today. A company shows up here 3 days after you email it by hand, if it has not replied.</p>}
    </Card>

    {!!board.data?.followUps.length && <Card title="Job application follow-ups due"><ul className="divide-y divide-line">{board.data.followUps.map(f =>
      <li key={f.job_id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><a className="font-semibold underline" href={f.apply_link} target="_blank" rel="noreferrer">{f.job_title}</a>, {f.company_name}</span>
        <Button disabled={done.isPending} onClick={() => done.mutate(f.job_id)}>Done</Button></li>)}</ul></Card>}

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{launch.map(([head, sub, href]) =>
      <a key={href} href={href} className="rounded-lg border border-line bg-card p-4 hover:border-dim"><span className="block font-semibold">{head}</span><span className="mt-1 block text-xs text-dim">{sub}</span></a>)}</div>
  </div>;
}
