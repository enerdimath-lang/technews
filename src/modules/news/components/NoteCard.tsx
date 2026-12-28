"use client";

import { Trash2 } from "lucide-react";
import { api, useAction } from "@/modules/shared/components/client";
import { CopyButton, ErrorText } from "@/modules/shared/components/ui";
import type { BriefingNote } from "@/generated/prisma/client";
import { formatDate } from "@/modules/shared/dates";

export function NoteCard({ note, links }: { note: BriefingNote; links: string[] }) {
  const { run, busy, error } = useAction();
  const remove = () => { if (window.confirm(`Delete "${note.title}"?`)) void run(() => api(`/api/notes/${note.id}`, "DELETE")); };
  return (
    <article className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-bold break-words">{note.title}</h3>
          <p className="mt-0.5 text-sm text-muted">{formatDate(note.createdAt)}, {note.source}</p>
        </div>
        <button onClick={remove} disabled={busy} aria-label={`Delete ${note.title}`} className="btn-icon -mt-2 -mr-2"><Trash2 size={17} /></button>
      </div>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed break-words marker:text-muted">{note.formattedSummary.map((b, i) => <li key={i}>{b}</li>)}</ul>
      {links.length > 0 && <ul className="mt-3 grid gap-1 text-sm">{links.map((l) => <li key={l} className="truncate"><a href={l} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline">{l}</a></li>)}</ul>}
      {note.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{note.tags.map((t) => <span key={t} className="chip">{t}</span>)}</div>}
      <details className="mt-4 text-sm">
        <summary className="font-medium text-muted">Original text</summary>
        <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-sunken p-3 font-sans whitespace-pre-wrap">{note.rawContent}</pre>
        <div className="mt-2"><CopyButton text={note.rawContent} label="Copy original" /></div>
      </details>
      <ErrorText>{error}</ErrorText>
    </article>
  );
}
