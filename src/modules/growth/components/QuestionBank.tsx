"use client";

import { useState } from "react";
import { CopyButton } from "@/modules/shared/components/ui";
import { QUESTION_BANK } from "@/modules/growth/questions";

/** A quick-reference card: glance at it just before a call. */
export function QuestionBank() {
  const [key, setKey] = useState<(typeof QUESTION_BANK)[number]["key"]>("recruiter");
  const set = QUESTION_BANK.find((s) => s.key === key)!;
  return (
    <section aria-labelledby="questions" className="card p-5">
      <h2 id="questions" className="text-lg font-bold">5 high-leverage questions</h2>
      <p className="mt-0.5 text-sm text-muted">The person asking calm, sharp questions is the one leading the call.</p>
      <div role="group" aria-label="Kind of call" className="mt-3 flex flex-wrap gap-1.5">
        {QUESTION_BANK.map((s) => (
          <button key={s.key} aria-pressed={s.key === key} onClick={() => setKey(s.key)} className="min-h-9 rounded-full border border-line bg-surface px-3.5 text-sm font-medium hover:bg-sunken aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-page">{s.label}</button>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">{set.note}</p>
      <ol className="mt-2 list-decimal space-y-2 pl-5 leading-relaxed marker:font-bold marker:text-muted">{set.questions.map((q) => <li key={q}>{q}</li>)}</ol>
      <div className="mt-4"><CopyButton text={set.questions.map((q, i) => `${i + 1}. ${q}`).join("\n")} label="Copy these five" /></div>
    </section>
  );
}
