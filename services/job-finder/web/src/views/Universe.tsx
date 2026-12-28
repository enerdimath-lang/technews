import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useRef, useState } from 'react';
import { api, useAction, type Company, type Contact } from '../api.ts';
import { Button, Empty, LinkButton, Loading, Pill, SIGNAL, ago, copyText, gmailUrl, openAndCopy, toast, who, type Tone } from '../ui.tsx';
import { Drawer } from './Drawer.tsx';

const DMARC: Record<string, Tone> = { reject: 'ok', quarantine: 'ok', none: 'warn', missing: 'warn' };
export const queueable = (c: Contact) => !!c.email && c.email_verified && c.email_source !== 'guessed' && !!c.ai_email_body && !c.email_queued_at && !c.do_not_contact && c.outreach_stage === 'NEW';

export function DnsPills({ c }: { c: Company }) {
  if (!c.audited_at) return <Pill>Audit pending</Pill>;
  return <span className="flex flex-wrap gap-1">
    <Pill tone={c.has_mx == null ? 'dim' : c.has_mx ? 'ok' : 'bad'}>{c.has_mx == null ? 'MX ?' : c.has_mx ? 'MX ok' : 'No MX'}</Pill>
    <Pill tone={c.has_spf == null ? 'dim' : c.has_spf ? 'ok' : 'warn'}>{c.has_spf == null ? 'SPF ?' : c.has_spf ? 'SPF ok' : 'No SPF'}</Pill>
    <Pill tone={c.dmarc_policy ? DMARC[c.dmarc_policy] : 'dim'} title={c.dmarc_policy ? undefined : 'The DNS lookup failed'}>DMARC {c.dmarc_policy ?? '?'}</Pill>
  </span>;
}

/** One company, ready to contact by hand: nothing here sends anything by itself. */
function CompanyCard({ c, open }: { c: Company; open: () => void }) {
  const p = c.contacts[0];
  const emailed = p?.sent.find(s => s.channel === 'EMAIL'), connected = p?.sent.find(s => s.channel === 'LINKEDIN_CONNECT');
  // "Mark sent" logs whichever you opened last; before that, the channel still to do.
  const [last, setLast] = useState<'email' | 'linkedin' | null>(null);
  const channel = last ?? (p?.email && !emailed ? 'email' : 'linkedin');
  const mark = useAction(() => channel === 'email' ? api(`/outbound/contacts/${p!.id}/manual-sent`, { body: { step: 'INITIAL' } }) : api(`/linkedin/${p!.id}/sent`, { body: { channel: 'LINKEDIN_CONNECT' } }),
    channel === 'email' ? 'Email logged. A nudge appears on Today in 3 days.' : 'Request logged. The follow-up message is due in 3 days.');
  const undo = useAction(() => api(`/outbound/contacts/${p!.id}/manual-sent`, { method: 'DELETE' }), 'Taken back');
  const sig = c.buying_signal ? SIGNAL[c.buying_signal] : null;
  const done = channel === 'email' ? !!emailed : !!connected;
  return <li className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><button type="button" className="text-left text-base font-semibold hover:text-ok" onClick={open}>{c.name}</button>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-dim"><a className="font-mono underline" href={`https://${c.domain}`} target="_blank" rel="noreferrer">{c.domain}</a>
          {c.headcount_range && <span>{c.headcount_range} people</span>}</div></div>
      <div className="flex flex-wrap justify-end gap-1"><Pill tone={c.country ? 'ai' : 'dim'}>{c.country ?? 'Country unknown'}</Pill>{sig && <Pill tone={sig[1]}>{sig[0]}</Pill>}</div>
    </div>
    {c.audit_line ? <button type="button" title="Copy the mini health report" onClick={() => copyText(c.audit_report!, 'Health report copied')}
      className="rounded-md border border-line bg-raised px-3 py-2 text-left font-mono text-xs hover:border-dim">{c.audit_line}<span className="ml-2 font-sans text-dim underline">copy report</span></button>
      : <p className="font-mono text-xs text-dim">Audit pending…</p>}
    {p ? <div>
      <div className="font-semibold">{who(p)}{p.role_title && p.full_name && <span className="font-normal text-dim"> · {p.role_title}</span>}{c.contacts.length > 1 && <button type="button" className="ml-2 text-xs font-normal text-dim underline" onClick={open}>+{c.contacts.length - 1} more</button>}</div>
      {p.email ? <div className="flex flex-wrap items-center gap-x-2 text-xs"><span className="break-all font-mono">{p.email}</span>
        {p.email_source === 'guessed' ? <span className="text-warn">guessed, check before sending</span> : !p.email_verified && <span className="text-bad">domain takes no mail</span>}
        <button type="button" className="text-dim underline" onClick={() => copyText(p.email!, 'Email address copied')}>copy email</button></div>
        : <div className="text-xs text-dim">No public email found. Connect on LinkedIn instead.</div>}
      <div className="mt-1 flex flex-wrap gap-1">{emailed && <Pill tone="ok">Emailed {ago(emailed.at)}</Pill>}{connected && <Pill tone="ok">LinkedIn request {ago(connected.at)}</Pill>}
        {p.outreach_stage === 'REPLIED' && <Pill tone="ok">Replied</Pill>}{p.do_not_contact && <Pill tone="bad">Do not contact</Pill>}</div>
    </div> : <p className="text-xs text-dim">Looking for a contact…</p>}
    {p && !p.do_not_contact && <div className="mt-auto grid grid-cols-2 gap-2 [&>*]:whitespace-nowrap [&>*]:px-2">
      {p.email && p.ai_email_subject && p.gmail_body
        ? <LinkButton kind={emailed ? 'plain' : 'primary'} href={gmailUrl(p.email, p.ai_email_subject, p.gmail_body)} onClick={() => setLast('email')}>Open in Gmail</LinkButton>
        : <Button disabled title={p.email ? 'The draft is not ready yet' : 'No email address yet'}>Open in Gmail</Button>}
      <Button disabled={!p.gmail_body} onClick={() => copyText(p.gmail_body!, 'Pitch copied')}>Copy pitch</Button>
      <Button kind={!p.email && !connected ? 'primary' : 'plain'} disabled={!p.ai_linkedin_note} title={p.exact_profile ? undefined : 'Opens a LinkedIn search for the founder'}
        onClick={() => { setLast('linkedin'); openAndCopy(p.open_url, p.ai_linkedin_note!, p.exact_profile ? 'Note copied. Paste it on LinkedIn.' : 'Note copied. Pick the founder in the search, then paste.'); }}>Connect on LinkedIn</Button>
      {done && channel === 'email' && Date.now() - Date.parse(emailed!.at) < 600_000 ? <Button disabled={undo.isPending} onClick={() => undo.mutate()}>Undo sent</Button>
        : <Button disabled={done || mark.isPending} onClick={() => mark.mutate()}>{done ? 'Sent' : channel === 'email' ? 'Mark email sent' : 'Mark request sent'}</Button>}
    </div>}
  </li>;
}

export function Universe() {
  const [f, setF] = useState({ search: '', region: '', has: '', size: 'fit_or_unknown', status: '' });
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [source, setSource] = useState('Apollo_CSV');
  const file = useRef<HTMLInputElement>(null);
  const q = useDeferredValue(f);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setPage(1); };

  const status = useQuery({ queryKey: ['discovery'], queryFn: () => api('/discovery/status'), refetchInterval: 3000 });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<{ offer_trial: boolean }>('/outbound/settings') });
  const busy = status.data?.discovery.running || status.data?.worker.running;
  const list = useQuery({
    queryKey: ['companies', q, page], placeholderData: p => p, refetchInterval: busy ? 4000 : 20_000,
    queryFn: () => api<{ total: number; limit: number; items: Company[] }>(`/outbound/companies?${new URLSearchParams({ ...q, page: String(page), limit: '24' })}`)
  });
  const discover = useAction(() => api('/discovery/international', { method: 'POST' }), 'Searching Y Combinator, GitHub and Hacker News');
  const upload = useAction((file: File) => {
    const d = new FormData(); d.append('source', source); d.append('file', file);
    return api('/companies/import-csv', { body: d });
  }, r => `Added ${r.companies} companies and ${r.contacts} contacts. ${r.duplicates} duplicates, ${r.skipped.length} rows without a website.`);
  const add = useAction((domain: string) => api('/outbound/companies', { body: { domain } }), r => r.newCompany ? 'Company added. Auditing it now.' : 'That company is already in your list');
  const trial = useAction((on: boolean) => api<{ redrafted: number }>('/outbound/settings', { method: 'PUT', body: { offer_trial: on } }), r => `Saved. ${r.redrafted} unsent drafts rewritten.`);
  const take = (x?: File | null) => { if (!x) return; if (!/\.csv$/i.test(x.name)) return toast('Choose a .csv file', true); upload.mutate(x); };

  const items = list.data?.items ?? [];
  const w = status.data?.worker, d = status.data?.discovery;
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / (list.data?.limit ?? 24)));
  const Select = ({ k, label, options }: { k: keyof typeof f; label: string; options: [string, string][] }) =>
    <select aria-label={label} value={f[k]} onChange={set(k)} className="field w-auto"><option value="">{label}</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;

  return <div className="grid grid-cols-1 gap-4">
    <section className="rounded-lg border border-line bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button kind="ai" disabled={busy || discover.isPending} onClick={() => discover.mutate()}>{d?.running ? 'Searching…' : 'Find international companies'}</Button>
        <form className="flex min-w-0 flex-1 basis-full gap-2 sm:basis-auto" onSubmit={e => { e.preventDefault(); const i = e.currentTarget.elements.namedItem('domain') as HTMLInputElement; if (i.value.trim()) add.mutate(i.value, { onSuccess: () => { i.value = ''; } }); }}>
          <input name="domain" aria-label="Company website" placeholder="Add one: company.com" className="field min-w-0 flex-1 sm:max-w-64" /><Button type="submit">Add</Button></form>
        <label className="flex items-center gap-2 text-sm" title="Adds: I can start right away, or do a one-week paid trial sprint">
          <input type="checkbox" className="size-4" checked={settings.data?.offer_trial ?? true} disabled={trial.isPending || !settings.data} onChange={e => trial.mutate(e.target.checked)} />
          Offer immediate start or a 1-week paid trial</label>
      </div>
      <div className="mt-2 font-mono text-xs text-dim" role="status">
        {w?.running ? `Auditing sites and finding contacts: ${w.done}/${w.total}` : d?.finishedAt
          ? Object.entries<any>(d.results).map(([k, r]) => <span key={k} className={`mr-4 inline-block ${r.error ? 'text-warn' : ''}`}>{k}: {r.error ?? `${r.found} found, ${r.added} new`}</span>)
          : 'US, UK, EU, Canada, Australia, Singapore and India, 10 to 25 people where the source says so.'}
      </div>
      <details className="mt-2 text-sm"><summary className="cursor-pointer text-dim">Import a CSV (Apollo, Wellfound, YC or your own)</summary>
        <p className="my-2 text-dim">It needs a website column. Name, title, email, LinkedIn, country and employee count are used when present.</p>
        <div className="flex flex-wrap gap-2">
          <select aria-label="CSV source" value={source} onChange={e => setSource(e.target.value)} className="field w-auto">
            <option value="Apollo_CSV">Apollo</option><option value="Wellfound_CSV">Wellfound</option><option value="YC_CSV">Y Combinator</option><option value="Manual">Other</option></select>
          <Button disabled={upload.isPending} onClick={() => file.current?.click()}>{upload.isPending ? 'Importing…' : 'Choose file'}</Button>
          <input ref={file} type="file" accept=".csv" hidden onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
        </div></details>
    </section>

    <div className="flex flex-wrap items-center gap-2">
      <input type="search" aria-label="Search companies" placeholder="Search company or contact" value={f.search} onChange={set('search')} className="field min-w-0 flex-1 sm:max-w-64" />
      {Select({ k: 'region', label: 'All countries', options: [['intl', 'International'], ['US', 'United States'], ['UK', 'United Kingdom'], ['EU', 'Europe'], ['CA', 'Canada'], ['AU', 'Australia & NZ'], ['SG', 'Singapore'], ['IN', 'India'], ['unknown', 'Unknown']] })}
      {Select({ k: 'has', label: 'Everyone', options: [['unsent', 'Email ready, not sent'], ['email', 'Has an email']] })}
      {Select({ k: 'size', label: 'Any size', options: [['fit_or_unknown', '10–25 or unknown'], ['fit', '10–25 confirmed']] })}
      {Select({ k: 'status', label: 'Active', options: [['OUTREACH_ACTIVE', 'Contacted'], ['REPLIED', 'Replied'], ['INTERVIEW', 'Interview'], ['ARCHIVED', 'Archived']] })}
      <span className="ml-auto font-mono text-xs text-dim">{list.data?.total ?? 0} companies</span>
    </div>
    {!list.data ? <Loading error={list.error} /> : !items.length ? <Empty>No companies here yet. Press "Find international companies", add a website, or import a CSV.</Empty> :
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{items.map(c => <CompanyCard key={c.id} c={c} open={() => setOpenId(c.id)} />)}</ul>}
    {pages > 1 && <div className="flex items-center justify-center gap-3"><Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="font-mono text-xs">{page} / {pages}</span><Button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>}
    {openId && items.some(c => c.id === openId) && <Drawer company={items.find(c => c.id === openId)!} onClose={() => setOpenId(null)} />}
  </div>;
}
