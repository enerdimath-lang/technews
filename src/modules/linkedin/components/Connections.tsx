"use client";

import { ExternalLink, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { CopyButton, Dialog, ErrorText } from "@/modules/shared/components/ui";
import type { LinkedInConnection } from "@/generated/prisma/client";
import { CONNECTION_STATUSES, CONNECTION_STATUS_KEYS, type ConnectionStatusKey } from "@/modules/shared/constants";
import { formatDate } from "@/modules/shared/dates";

/** Mirrors NOTE_LIMIT in note.ts, which cannot be imported here because it pulls in the AI client. */
const NOTE_LIMIT = 280;

const peopleSearch = (company: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} (recruiter OR "engineering manager" OR founder)`)}`;

/** The note box with its character counter. Over the limit turns the counter red, since LinkedIn would cut it. */
function NoteField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const over = value.length > NOTE_LIMIT;
  return (
    <div>
      <textarea aria-label="Connection note" rows={5} maxLength={300} value={value} onChange={(e) => onChange(e.target.value)} className="field leading-relaxed" />
      <p className={`mt-1 text-right text-xs font-medium tabular-nums ${over ? "text-red" : "text-muted"}`}>{value.length} of {NOTE_LIMIT} characters{over && ": shorten it"}</p>
    </div>
  );
}

type Drafted = LinkedInConnection & { ai: boolean };

/** The "Draft LinkedIn note" button on an opportunity card. */
export function LinkedInNoteButton({ opportunityId, company }: { opportunityId: string; company: string }) {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<Drafted | null>(null);
  const [note, setNote] = useState("");
  const close = () => { setOpen(false); setDraft(null); setName(""); };
  const write = () => run(async () => {
    const row = await api<Drafted>("/api/linkedin", "POST", { opportunityId, name });
    setDraft(row);
    setNote(row.note);
  });
  const markSent = async () => { if (draft && (await run(() => api(`/api/linkedin/${draft.id}`, "PATCH", { status: "SENT", note })))) close(); };
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn"><LinkedInMark />Draft LinkedIn note</button>
      <Dialog title={`LinkedIn note: ${company}`} open={open} onClose={close}>
        {!draft ? (
          <form onSubmit={(e) => { e.preventDefault(); void write(); }} className="grid gap-4">
            <p className="text-muted">Find the recruiter or hiring manager first, then add their first name so the note is personal.</p>
            <a href={peopleSearch(company)} target="_blank" rel="noopener noreferrer" className="btn justify-self-start"><Search size={16} />Find people at {company}<ExternalLink size={13} aria-label="(opens in a new tab)" /></a>
            <label className="grid gap-1.5 text-sm font-semibold">Their first name (optional)<input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus className="field font-normal" /></label>
            <ErrorText>{error}</ErrorText>
            <div><button disabled={busy} className="btn btn-primary">{busy ? "Writing…" : "Write the note"}</button></div>
          </form>
        ) : (
          <div className="grid gap-3">
            {!draft.ai && <p className="rounded-lg bg-sunken px-3 py-2 text-sm">This is the built-in template. Add LLM_API_KEY for notes written for each person.</p>}
            <NoteField value={note} onChange={setNote} />
            <p className="text-sm text-muted">Saved as a draft under LinkedIn notes. Paste it into LinkedIn&apos;s &quot;Add a note&quot; box, then mark it sent.</p>
            <ErrorText>{error}</ErrorText>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={note} label="Copy note" />
              <button disabled={busy || note.length > NOTE_LIMIT || !note.trim()} onClick={markSent} className="btn btn-primary">I sent it: mark as Sent</button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}

/** A small "in" mark, since the icon set has no brand icons. */
function LinkedInMark() {
  return <span aria-hidden className="grid size-4 place-items-center rounded-[3px] bg-current"><span className="text-[10px] leading-none font-bold text-surface">in</span></span>;
}

/** The standalone quick-add form: for people you found yourself, with no listing behind them. */
export function NewConnection() {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const ok = await run(() => api("/api/linkedin", "POST", { name: value("name"), company: value("company"), role: value("role"), profileUrl: value("profileUrl") || undefined, context: value("context") }));
    if (ok) setOpen(false);
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-primary"><Plus size={16} />New LinkedIn connection</button>
      <Dialog title="New LinkedIn connection" open={open} onClose={() => setOpen(false)}>
        <form onSubmit={submit} className="grid gap-4 text-sm font-semibold">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5">Their name<input name="name" maxLength={100} autoFocus placeholder="Priya Sharma" className="field font-normal" /></label>
            <label className="grid gap-1.5">Company<input name="company" required maxLength={120} className="field font-normal" /></label>
          </div>
          <label className="grid gap-1.5">Role you are interested in, or their title (optional)<input name="role" maxLength={160} placeholder="Forward Deployed Engineer" className="field font-normal" /></label>
          <label className="grid gap-1.5">Their LinkedIn profile link (optional)<input name="profileUrl" type="url" placeholder="https://www.linkedin.com/in/…" className="field font-normal" /></label>
          <label className="grid gap-1.5">Why you are reaching out (optional)<textarea name="context" rows={2} maxLength={500} placeholder="Their post about email deliverability" className="field font-normal" /></label>
          <ErrorText>{error}</ErrorText>
          <div><button disabled={busy} className="btn btn-primary">{busy ? "Writing the note…" : "Write the note"}</button></div>
        </form>
      </Dialog>
    </>
  );
}

const STATUS_TONE: Record<ConnectionStatusKey, string> = { DRAFT: "", SENT: "bg-accent-soft text-accent", ACCEPTED: "bg-accent text-on-accent", REPLIED: "bg-ink text-page" };

export function ConnectionCard({ connection }: { connection: LinkedInConnection }) {
  const { run, busy, error } = useAction();
  const [note, setNote] = useState(connection.note);
  const patch = (body: object) => run(() => api(`/api/linkedin/${connection.id}`, "PATCH", body));
  const remove = () => { if (window.confirm(`Delete the note for ${connection.name || connection.company}?`)) void run(() => api(`/api/linkedin/${connection.id}`, "DELETE")); };
  const dirty = note.trim() !== connection.note;
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-bold break-words">{connection.name || "Someone"} <span className="font-normal text-muted">at {connection.company}</span></h3>
          <p className="mt-0.5 text-sm text-muted">
            {[connection.role, connection.sentAt ? `sent ${formatDate(connection.sentAt)}` : `drafted ${formatDate(connection.createdAt)}`].filter(Boolean).join(", ")}
          </p>
        </div>
        <span className={`chip shrink-0 ${STATUS_TONE[connection.status]}`}>{CONNECTION_STATUSES[connection.status]}</span>
      </div>
      <div className="mt-3"><NoteField value={note} onChange={setNote} /></div>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <CopyButton text={note} label="Copy note" />
        {dirty && <button disabled={busy || !note.trim()} onClick={() => patch({ note })} className="btn">Save changes</button>}
        <a href={connection.profileUrl ?? peopleSearch(connection.company)} target="_blank" rel="noopener noreferrer" className="btn">{connection.profileUrl ? "Open profile" : "Find on LinkedIn"}<ExternalLink size={13} aria-label="(opens in a new tab)" /></a>
        <select aria-label={`Status of the request to ${connection.name || connection.company}`} value={connection.status} disabled={busy} onChange={(e) => patch({ status: e.target.value })} className="field ml-auto w-auto font-medium">
          {CONNECTION_STATUS_KEYS.map((s) => <option key={s} value={s}>{CONNECTION_STATUSES[s]}</option>)}
        </select>
        <button onClick={remove} disabled={busy} aria-label="Delete" title="Delete" className="btn-icon"><Trash2 size={17} /></button>
      </div>
      <ErrorText>{error}</ErrorText>
    </article>
  );
}
