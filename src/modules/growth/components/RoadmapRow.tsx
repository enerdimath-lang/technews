"use client";

import { ExternalLink, NotebookPen, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { Dialog, ErrorText } from "@/modules/shared/components/ui";
import type { LearningItem } from "@/generated/prisma/client";
import { RESOURCE_TYPES } from "@/modules/shared/constants";

/** One step of the roadmap: tick it when done, keep notes beside it. */
export function RoadmapRow({ item }: { item: LearningItem }) {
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
    <li className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <input type="checkbox" checked={done} disabled={busy} onChange={() => patch({ status: done ? "TO_LEARN" : "COMPLETED" })} aria-label={`${done ? "Mark as not done" : "Mark as done"}: ${item.title}`} className="mt-1 size-5 shrink-0 accent-accent" />
      <div className="min-w-0 flex-1">
        <p className={`font-semibold break-words ${done ? "text-muted line-through" : ""}`}>
          {item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{item.title}<ExternalLink size={13} className="ml-1.5 inline text-muted" aria-label="(opens in a new tab)" /></a> : item.title}
        </p>
        <p className="mt-0.5 text-sm text-muted">{[RESOURCE_TYPES[item.resourceType], `${item.estimatedMinutes} min`, ...item.tags].join(", ")}</p>
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="flex shrink-0">
        <button onClick={() => { setNotes(item.notes); setOpen(true); }} aria-label={item.notes ? "Open notes" : "Add notes"} title="Notes" className="btn-icon"><NotebookPen size={17} className={item.notes ? "text-accent" : ""} /></button>
        <button onClick={remove} disabled={busy} aria-label={`Delete ${item.title}`} title="Delete" className="btn-icon"><Trash2 size={17} /></button>
      </div>
      <Dialog title={`Notes: ${item.title}`} open={open} onClose={() => setOpen(false)}>
        <textarea autoFocus aria-label="Notes" rows={14} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Commands, code snippets and the one thing to remember" className="field font-mono" />
        <ErrorText>{error}</ErrorText>
        <button onClick={save} disabled={busy} className="btn btn-primary mt-3">{busy ? "Saving…" : "Save notes"}</button>
      </Dialog>
    </li>
  );
}
