"use client";

import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { CopyButton, ErrorText } from "@/modules/shared/components/ui";

/** The summary every pitch is written from. Keep it to things you can back up in a repository. */
export function ResumeSummary({ initial }: { initial: string }) {
  const { run, busy, error } = useAction();
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(false);
  const save = async () => setSaved(await run(() => api("/api/portfolio/profile", "PUT", { resumeSummary: text })));
  return (
    <section aria-labelledby="summary" className="card p-5">
      <h2 id="summary" className="text-lg font-bold">Resume summary</h2>
      <p className="mt-0.5 text-sm text-muted">Draft pitch on the Opportunities tab writes from this text. Do not add customers, revenue or years you cannot show.</p>
      <textarea aria-label="Resume summary" rows={6} maxLength={3000} value={text} onChange={(e) => { setSaved(false); setText(e.target.value); }} className="field mt-3 leading-relaxed" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={save} disabled={busy || text.trim() === initial.trim()} className="btn btn-primary">{busy ? "Saving…" : "Save summary"}</button>
        <CopyButton text={text} label="Copy summary" />
        <p aria-live="polite" className="text-sm text-muted">{saved ? "Saved. New pitches use it from now on." : ""}</p>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
