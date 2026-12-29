"use client";

import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";
import type { MasterProfile } from "@/modules/portfolio/masterProfile";

/** The facts every tailored resume is built from. The resume builder reorders these lines and never writes new ones. */
export function MasterProfileEditor({ initial, saved }: { initial: MasterProfile; saved: boolean }) {
  const { run, busy, error } = useAction();
  const start = JSON.stringify(initial, null, 2);
  const [text, setText] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const save = async () => {
    let masterProfile: unknown;
    try {
      masterProfile = JSON.parse(text);
    } catch (e) {
      setProblem(`This is not valid JSON: ${(e as Error).message}`);
      return;
    }
    setProblem(null);
    setDone(await run(() => api("/api/portfolio/master-profile", "PUT", { masterProfile })));
  };
  return (
    <section aria-labelledby="master-profile" className="card p-5">
      <h2 id="master-profile" className="text-lg font-bold">Master profile for tailored resumes</h2>
      <p className="mt-0.5 text-sm text-muted">
        Tailor Resume on the Job &amp; Retainer Copilot tab builds each resume from this and nothing else: it reorders and trims these lines for the role and never adds one. Fill in your name, email, links, experience and education, and keep every line to something you can show.
        {!saved && " This is the starting text; it is not saved yet."}
      </p>
      <textarea aria-label="Master profile as JSON" rows={18} spellCheck={false} value={text} onChange={(e) => { setDone(false); setText(e.target.value); }} className="field mt-3 font-mono text-xs leading-relaxed sm:text-xs" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={save} disabled={busy || (saved && text === start)} className="btn btn-primary">{busy ? "Saving…" : "Save master profile"}</button>
        <p aria-live="polite" className="text-sm text-muted">{done ? "Saved. New resumes use it from now on." : ""}</p>
      </div>
      <ErrorText>{problem ?? error}</ErrorText>
    </section>
  );
}
