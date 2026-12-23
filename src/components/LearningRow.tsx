"use client";

import { ExternalLink, NotebookPen, Pin, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/components/client";
import { Dialog, ErrorText } from "@/components/ui";
import type { LearningItem } from "@/generated/prisma/client";
import { LEARNING_STATUSES, LEARNING_STATUS_KEYS, RESOURCE_TYPES } from "@/lib/constants";

export function LearningRow({ item, isFocus }: { item: LearningItem; isFocus: boolean }) {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(item.notes);
  const patch = (body: object) => run(() => api(`/api/learning/${item.id}`, "PATCH", body));
  const done = item.status === "COMPLETED";
  const save = async () => { if (await patch({ notes })) setOpen(false); };
  const remove = async () => {
    if (window.confirm(`Delete "${item.title}"${item.notes ? " and its notes" : ""}?`)) await run(() => api(`/api/learning/${item.id}`, "DELETE"));
  };
  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className={`font-semibold break-words ${done ? "text-muted line-through" : ""}`}>
          {item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{item.title}<ExternalLink size={13} className="ml-1.5 inline text-muted" aria-label="(opens in a new tab)" /></a> : item.title}
        </p>
        <p className="mt-0.5 text-sm text-muted">{[RESOURCE_TYPES[item.resourceType], `${item.estimatedMinutes} min`, ...item.tags].join(", ")}</p>
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="flex items-center gap-1">
        <select aria-label={`Status of ${item.title}`} value={item.status} disabled={busy} onChange={(e) => patch({ status: e.target.value })} className="field mr-1 w-auto">
          {LEARNING_STATUS_KEYS.map((s) => <option key={s} value={s}>{LEARNING_STATUSES[s]}</option>)}
        </select>
        <button onClick={() => patch({ focusToday: true })} disabled={busy || isFocus || done} aria-label={isFocus ? "This is today's focus" : "Make this today's focus"} title="Make this today's focus" className="btn-icon"><Pin size={17} className={isFocus ? "fill-accent text-accent" : ""} /></button>
        <button onClick={() => { setNotes(item.notes); setOpen(true); }} aria-label={item.notes ? "Open notes" : "Add notes"} title="Notes" className="btn-icon"><NotebookPen size={17} className={item.notes ? "text-accent" : ""} /></button>
        <button onClick={remove} disabled={busy} aria-label="Delete" title="Delete" className="btn-icon"><Trash2 size={17} /></button>
      </div>
      <Dialog title={`Notes: ${item.title}`} open={open} onClose={() => setOpen(false)}>
        <textarea autoFocus aria-label="Notes" rows={14} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Code snippets, commands and key takeaways" className="field font-mono" />
        <ErrorText>{error}</ErrorText>
        <button onClick={save} disabled={busy} className="btn btn-primary mt-3">{busy ? "Saving…" : "Save notes"}</button>
      </Dialog>
    </li>
  );
}
