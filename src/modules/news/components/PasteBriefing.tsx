"use client";

import { ClipboardPaste } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { Dialog, ErrorText } from "@/modules/shared/components/ui";

export function PasteBriefing() {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (await run(() => api("/api/notes", "POST", { content }))) {
      setContent("");
      setOpen(false);
    }
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="btn btn-primary"><ClipboardPaste size={16} />Paste a note</button>
      <Dialog title="Save a note" open={open} onClose={() => setOpen(false)}>
        <form onSubmit={submit}>
          <label htmlFor="paste" className="text-muted">Paste a summary, link or idea. The title, tags and bullets are added for you.</label>
          <textarea id="paste" autoFocus required maxLength={50_000} rows={11} value={content} onChange={(e) => setContent(e.target.value)} className="field mt-3" />
          <ErrorText>{error}</ErrorText>
          <button disabled={busy} className="btn btn-primary mt-3">{busy ? "Saving…" : "Save note"}</button>
        </form>
      </Dialog>
    </>
  );
}
