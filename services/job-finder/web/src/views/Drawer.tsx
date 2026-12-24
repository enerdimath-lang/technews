import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, useAction, type Company, type Contact } from '../api.ts';
import { Button, Pill, STEP, copyText, words } from '../ui.tsx';
import { DnsPills, queueable } from './Universe.tsx';

const FIELDS = ['full_name', 'role_title', 'email', 'linkedin_url', 'timezone', 'ai_email_subject', 'ai_email_body', 'ai_linkedin_note', 'ai_followup_dm'] as const;
type Draft = Record<(typeof FIELDS)[number], string>;
const toDraft = (c: Contact) => Object.fromEntries(FIELDS.map(k => [k, c[k] ?? ''])) as Draft;

function ContactEditor({ c }: { c: Contact }) {
  const [d, setD] = useState(() => toDraft(c));
  const [preview, setPreview] = useState(false);
  const saved = toDraft(c);
  const changed = FIELDS.filter(k => d[k] !== saved[k]);
  const base = useRef(JSON.stringify(saved));
  // Take server changes (regenerate, enrichment) unless there are unsaved edits.
  useEffect(() => { const now = JSON.stringify(toDraft(c)); if (now !== base.current) { if (JSON.stringify(d) === base.current) setD(toDraft(c)); base.current = now; } }, [c]);

  const save = useAction((body: object) => api<Contact>(`/outbound/contacts/${c.id}`, { method: 'PATCH', body }), 'Saved');
  const act = useAction((path: string) => api(`/outbound/contacts/${c.id}/${path}`, { method: 'POST' }), 'Updated');
  const queue = useAction((on: boolean) => api(`/outbound/contacts/${on ? 'queue' : 'unqueue'}`, { body: { ids: [c.id] } }), r => 'queued' in r ? (r.queued ? 'Added to the email queue' : 'Not queued: check the address and draft') : 'Removed from the queue');
  const pv = useQuery({ queryKey: ['preview', c.id, c.ai_email_body, c.ai_email_subject, c.ai_followup_dm], enabled: preview, queryFn: () => api<Record<string, { subject: string; text: string }>>(`/outbound/contacts/${c.id}/preview`) });
  const F = (k: keyof Draft, label: string, rows = 0) => <label className="block"><span className="mb-1 flex justify-between text-xs text-dim">{label}{k === 'ai_linkedin_note' && <span className={`font-mono ${d[k].length > 280 ? 'text-bad' : ''}`}>{d[k].length}/280</span>}</span>
    {rows ? <textarea rows={rows} className="field" value={d[k]} onChange={e => setD({ ...d, [k]: e.target.value })} /> : <input className="field" value={d[k]} onChange={e => setD({ ...d, [k]: e.target.value })} />}</label>;

  return <div className="grid gap-3 border-t border-line pt-5">
    <div className="flex flex-wrap items-center gap-2">
      <Pill>{words(c.outreach_stage)}</Pill>
      {c.pitch_source && <Pill tone={c.pitch_source === 'template' ? 'dim' : 'ai'}>{c.pitch_source === 'template' ? 'Template draft' : c.pitch_source === 'edited' ? 'Edited by you' : `Drafted by ${c.pitch_source}`}</Pill>}
      {c.do_not_contact && <Pill tone="bad">Do not contact</Pill>}
      {c.profile_url && <a className="text-xs underline" href={c.profile_url} target="_blank" rel="noreferrer">Source profile</a>}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">{F('full_name', 'Name')}{F('role_title', 'Role')}{F('email', 'Email')}{F('timezone', 'Timezone (e.g. Europe/London)')}</div>
    {F('linkedin_url', 'LinkedIn profile')}
    {c.email && <div className="rounded-md border border-line bg-raised p-3 text-xs">
      {c.email_source === 'guessed'
        ? <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-warn">This address is a guess from the name. The domain accepts mail, but the mailbox may not exist. Check it first: one bounce can stop all sending.</span>
          <Button disabled={save.isPending} onClick={() => save.mutate({ email: c.email })}>I checked it, use it</Button></div>
        : c.email_verified ? <span className="text-ok">The domain accepts mail (MX found).</span> : <span className="text-bad">This address bounced, or its domain does not accept mail.</span>}</div>}
    {F('ai_email_subject', 'Email subject')}{F('ai_email_body', 'Email', 9)}{F('ai_linkedin_note', 'LinkedIn connection note', 4)}{F('ai_followup_dm', 'Day-3 follow-up (email and LinkedIn DM)', 5)}
    <div className="flex flex-wrap gap-2">
      <Button kind="primary" disabled={!changed.length || save.isPending} onClick={() => save.mutate(Object.fromEntries(changed.map(k => [k, d[k]])))}>Save changes</Button>
      {c.email_queued_at ? <Button onClick={() => queue.mutate(false)}>Remove from email queue</Button>
        : <Button disabled={!queueable(c) || changed.length > 0} title={changed.length ? 'Save your changes first' : undefined} onClick={() => queue.mutate(true)}>Queue email</Button>}
      <Button disabled={act.isPending} onClick={() => { if (c.pitch_source !== 'edited' || confirm('Replace your edited text with a new draft?')) act.mutate('regenerate'); }}>Redraft</Button>
      <Button disabled={!c.ai_email_body} aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview as sent'}</Button>
    </div>
    {preview && pv.data && <div className="grid gap-3">{Object.entries(pv.data).map(([k, m]) => <div key={k} className="rounded-md border border-line bg-canvas p-3">
      <div className="text-xs text-dim">{STEP[k]}</div><div className="font-semibold">{m.subject}</div><pre className="mt-2 whitespace-pre-wrap font-sans">{m.text}</pre></div>)}</div>}
    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
      <Button disabled={c.outreach_stage === 'REPLIED'} onClick={() => act.mutate('replied')}>They replied</Button>
      <Button onClick={() => act.mutate('bounced')}>It bounced</Button>
      <Button kind={c.do_not_contact ? 'plain' : 'danger'} onClick={() => save.mutate({ do_not_contact: !c.do_not_contact })}>{c.do_not_contact ? 'Allow contact again' : 'Do not contact'}</Button>
    </div>
  </div>;
}

export function Drawer({ company: c, onClose }: { company: Company; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  const status = useAction((s: string) => api(`/outbound/companies/${c.id}`, { method: 'PATCH', body: { status: s } }), 'Status updated');
  const audit = useAction(() => api(`/outbound/companies/${c.id}/audit`, { method: 'POST' }), 'DNS checked again');
  const add = useAction((b: object) => api(`/outbound/companies/${c.id}/contacts`, { body: b }), 'Contact added');
  const find = useAction(() => api(`/outbound/companies/${c.id}/find-contacts`, { method: 'POST' }), 'Looked again for founders, emails and LinkedIn links');
  return <dialog ref={ref} onClose={onClose} onClick={e => { if (e.target === ref.current) ref.current?.close(); }} aria-label={c.name}
    className="m-0 ml-auto h-dvh max-h-none w-full max-w-2xl border-l border-line bg-card p-0 text-ink backdrop:bg-black/60">
    <div className="grid gap-5 p-6">
      <div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-bold">{c.name}</h2><a className="font-mono text-xs text-dim underline" href={`https://${c.domain}`} target="_blank" rel="noreferrer">{c.domain}</a></div>
        <Button onClick={() => ref.current?.close()}>Close</Button></div>
      {c.website_summary && <p className="text-dim">{c.website_summary}</p>}
      <DnsPills c={c} />
      {c.dns_audit_hook && <p className="rounded-md border border-warn/40 bg-warn/10 p-3">{c.dns_audit_hook}.</p>}
      {c.audit_report && <div className="rounded-md border border-line bg-raised p-3"><pre className="whitespace-pre-wrap font-mono text-xs">{c.audit_report}</pre>
        <Button className="mt-2" onClick={() => copyText(c.audit_report!, 'Health report copied')}>Copy report</Button></div>}
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Company status" className="field w-auto" value={c.status} onChange={e => status.mutate(e.target.value)}>{['NEW', 'AUDITED', 'QUEUED', 'OUTREACH_ACTIVE', 'REPLIED', 'INTERVIEW', 'ARCHIVED'].map(s => <option key={s} value={s}>{words(s)}</option>)}</select>
        <Button disabled={audit.isPending} onClick={() => audit.mutate()}>{audit.isPending ? 'Checking…' : 'Check DNS again'}</Button>
        {c.source_url && <a className="text-xs underline" href={c.source_url} target="_blank" rel="noreferrer">Where this came from</a>}
        <Button disabled={find.isPending} onClick={() => find.mutate()}>{find.isPending ? 'Looking…' : 'Find contacts again'}</Button>
        <Button onClick={() => setAdding(!adding)}>Add contact</Button>
        {c.linkedin_url && <a className="text-xs underline" href={c.linkedin_url} target="_blank" rel="noreferrer">Company on LinkedIn</a>}
        <a className="text-xs underline" href={c.founder_search_url} target="_blank" rel="noreferrer">Search founders on LinkedIn</a>
      </div>
      {adding && <form className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); add.mutate(Object.fromEntries(new FormData(e.currentTarget)), { onSuccess: () => setAdding(false) }); }}>
        <input name="full_name" required aria-label="Name" placeholder="Name" className="field" /><input name="role_title" aria-label="Role" placeholder="Role" className="field" />
        <input name="email" type="email" aria-label="Email" placeholder="Email" className="field" /><input name="linkedin_url" aria-label="LinkedIn profile" placeholder="LinkedIn profile" className="field" />
        <Button type="submit" kind="primary" disabled={add.isPending}>{add.isPending ? 'Adding…' : 'Add contact'}</Button></form>}
      {c.contacts.length ? c.contacts.map(p => <ContactEditor key={p.id} c={p} />) : <p className="text-dim">No contact yet. Find the founder or CTO and add them to get a draft.</p>}
    </div>
  </dialog>;
}
