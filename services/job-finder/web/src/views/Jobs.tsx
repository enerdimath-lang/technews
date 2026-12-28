import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, useAction, type Job } from '../api.ts';
import { Button, Empty, LinkButton, Loading, Pill, toast, when } from '../ui.tsx';

function JobCard({ j }: { j: Job }) {
  const applied = useAction(() => api(`/applications/${j.id}/applied`, { method: 'POST' }), 'Marked as applied');
  const [making, setMaking] = useState(false);
  // Saves a tailored version for this job, then downloads it. The master resume is never changed.
  const resume = async () => {
    setMaking(true);
    try {
      const { version } = await api<{ version: { id: number } }>('/resume/versions', { body: { jobId: j.id } });
      const res = await fetch(`/api/resume/versions/${version.id}/download?format=pdf`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The PDF could not be made');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await res.blob()), download: /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'resume.pdf' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      toast('Tailored resume downloaded');
    } catch (e: any) { toast(`${e.message}. Check your resume on the Profile page.`, true); }
    setMaking(false);
  };
  return <li className="rounded-lg border border-line bg-card p-4 sm:p-5">
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1"><h3 className="text-base font-semibold">{j.job_title}</h3><p className="text-dim">{j.company_name}{j.posted_date && ` · posted ${when(j.posted_date)}`} · {j.source}</p></div>
      <div className="text-right"><div className="font-mono text-2xl font-semibold text-ok">{j.match_score}</div><div className="text-xs text-dim">match</div></div>
    </div>
    <div className="mt-3 flex flex-wrap gap-1.5">
      <Pill tone={j.india_friendly ? 'ok' : 'warn'}>{j.remote_scope}</Pill>
      <Pill tone={j.full_time ? 'ok' : 'warn'}>{j.full_time ? 'Full-time' : j.job_type || 'Not full-time'}</Pill>
      <Pill tone={j.experience === 'Not stated' ? 'dim' : 'ok'}>Experience: {j.experience}</Pill>
      <Pill tone="ai">{j.role_family || j.match_profile}</Pill>
    </div>
    {j.matched.length > 0 && <p className="mt-2 text-xs text-dim">Matches your {j.matched.join(', ')}</p>}
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Button disabled={making} onClick={resume}>{making ? 'Making…' : 'Tailored resume PDF'}</Button>
      <LinkButton href={j.hiring_manager_url}>Find hiring manager</LinkButton>
      <LinkButton kind="primary" href={j.apply_link}>Apply now</LinkButton>
      <Button disabled={applied.isPending} onClick={() => applied.mutate()}>Mark applied</Button>
    </div>
  </li>;
}

export function Jobs() {
  const [limit, setLimit] = useState(5);
  const q = useQuery({ queryKey: ['top-jobs', limit], placeholderData: p => p, queryFn: () => api<{ total: number; lastFetch: string | null; jobs: Job[] }>(`/jobs/top?limit=${limit}`) });
  const fetchNew = useAction(() => api<{ fetched: number }>('/jobs/fetch', { method: 'POST' }), r => `Checked every source: ${r.fetched} postings read`);
  if (!q.data) return <Loading error={q.error} />;
  const { jobs, total } = q.data;
  return <div className="grid grid-cols-1 gap-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-lg font-bold">Top {jobs.length || ''} picks for you</h2>
        <p className="text-dim">Full-time roles for about 2 years of experience: forward deployed, backend (Node.js), email infrastructure and AI automation. Senior and 5+ year roles are left out.</p></div>
      <div className="flex gap-2"><Button kind="ai" disabled={fetchNew.isPending} onClick={() => fetchNew.mutate()}>{fetchNew.isPending ? 'Fetching, about a minute…' : 'Fetch new jobs'}</Button>
        <LinkButton href="/jobs.html" target="_self">All jobs and filters</LinkButton></div>
    </div>
    {jobs.length ? <ul className="grid gap-3">{jobs.map(j => <JobCard key={j.id} j={j} />)}</ul>
      : <Empty>No open matches from the last 7 days. Press "Fetch new jobs" to check every source now.</Empty>}
    {total > jobs.length && <div className="text-center"><Button onClick={() => setLimit(limit + 10)}>Show more ({total - jobs.length} more matches)</Button></div>}
  </div>;
}
