"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/client";
import { CopyButton, Dialog, ErrorText } from "@/components/ui";
import type { Draft } from "@/lib/ingestors/llmProcessor";

export function DraftDialog({ title, endpoint, id, open, onClose }: { title: string; endpoint: string; id: string; open: boolean; onClose: () => void }) {
  const [result, setResult] = useState<{ drafts: Draft; ai: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || result || error) return;
    let active = true;
    api<{ drafts: Draft; ai: boolean }>(endpoint, "POST", { id })
      .then((r) => active && setResult(r))
      .catch((e: Error) => active && setError(e.message));
    return () => { active = false; };
  }, [open, result, error, endpoint, id]);

  return (
    <Dialog title={title} open={open} onClose={onClose}>
      {!result && !error && <p role="status" className="py-8 text-center text-muted">Writing a draft…</p>}
      <ErrorText>{error}</ErrorText>
      {error && <button className="btn mt-3" onClick={() => setError(null)}>Try again</button>}
      {result && (
        <div className="grid gap-5">
          {!result.ai && <p className="rounded-lg bg-sunken px-3 py-2 text-sm">This is a basic template. Add LLM_API_KEY to get drafts written for each item.</p>}
          {result.drafts.map((draft, i) => (
            <label key={draft.label} className="grid gap-1.5">
              <span className="text-sm font-semibold">{draft.label}</span>
              <textarea
                className="field leading-relaxed" rows={Math.min(14, draft.body.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 58)), 1))} value={draft.body}
                onChange={(e) => setResult({ ...result, drafts: result.drafts.map((d, j) => (j === i ? { ...d, body: e.target.value } : d)) })}
              />
              <span><CopyButton text={draft.body} label={`Copy ${draft.label.replace(/^(?!LinkedIn)./, (c) => c.toLowerCase())}`} /></span>
            </label>
          ))}
          <div><button className="btn" onClick={() => setResult(null)}>Write another version</button></div>
        </div>
      )}
    </Dialog>
  );
}
