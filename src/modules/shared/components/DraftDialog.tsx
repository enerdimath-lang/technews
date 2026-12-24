"use client";

import { useEffect, useState } from "react";
import { api } from "@/modules/shared/components/client";
import { CopyButton, Dialog, ErrorText } from "@/modules/shared/components/ui";
import type { Draft } from "@/modules/shared/llm";

type Result = { drafts: Draft; ai: boolean; project?: string };

export function DraftDialog({ title, endpoint, id, open, onClose, drawer = false }: { title: string; endpoint: string; id: string; open: boolean; onClose: () => void; drawer?: boolean }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || result || error) return;
    let active = true;
    api<Result>(endpoint, "POST", { id })
      .then((r) => active && setResult(r))
      .catch((e: Error) => active && setError(e.message));
    return () => { active = false; };
  }, [open, result, error, endpoint, id]);

  return (
    <Dialog title={title} open={open} onClose={onClose} drawer={drawer}>
      {!result && !error && <p role="status" className="py-8 text-center text-muted">Writing a draft…</p>}
      <ErrorText>{error}</ErrorText>
      {error && <button className="btn mt-3" onClick={() => setError(null)}>Try again</button>}
      {result && (
        <div className="grid gap-5">
          {result.project && <p className="text-sm text-muted">Uses <strong className="text-ink">{result.project}</strong> as proof and your saved resume summary. Read it once and make sure every line is true before you send it.</p>}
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
