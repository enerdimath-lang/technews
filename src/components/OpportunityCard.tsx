"use client";

import { ExternalLink, Send } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/components/client";
import { DraftDialog } from "@/components/DraftDialog";
import { CopyButton, ErrorText } from "@/components/ui";
import type { Opportunity } from "@/generated/prisma/client";
import { COMPANY_SIZES, OPPORTUNITY_STATUSES, OPPORTUNITY_STATUS_KEYS, ROLE_TYPES } from "@/lib/constants";
import { formatDate } from "@/lib/dates";

export function OpportunityCard({ job }: { job: Omit<Opportunity, "description"> }) {
  const { run, busy, error } = useAction();
  const [pitching, setPitching] = useState(false);
  const small = job.companySizeTag === "SMALL_STARTUP";
  const strong = job.matchScore >= 75;
  return (
    <article className="card flex gap-3 p-4 sm:gap-5 sm:p-5">
      <div className="w-16 shrink-0 text-center">
        <p className={`text-2xl leading-none font-bold tabular-nums ${strong ? "text-accent" : job.matchScore >= 50 ? "" : "text-muted"}`}>{job.matchScore}%</p>
        <p className="mt-1 text-xs text-muted">match</p>
      </div>
      <div className="min-w-0 flex-1">
        <h3 title={job.title} className="line-clamp-2 text-lg leading-snug font-bold break-words">
          {job.url ? (
            <a href={job.url} target="_blank" rel="noopener" className="hover:underline">{job.title}<ExternalLink size={14} className="ml-1.5 inline text-muted" aria-label="(opens in a new tab)" /></a>
          ) : job.title}
        </h3>
        <p className="mt-0.5 text-muted">{job.company}, via {job.source}, {formatDate(job.postedAt)}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {job.companySizeTag && <span className={`chip ${small ? "bg-accent text-on-accent" : ""}`}>{COMPANY_SIZES[job.companySizeTag]}</span>}
          <span className="chip">{ROLE_TYPES[job.roleType]}</span>
          <span className="chip max-w-full"><span className="truncate">{job.location}</span></span>
          {job.salaryOrRate && <span className="chip">{job.salaryOrRate}</span>}
        </div>
        <p className="mt-3 leading-relaxed">{job.matchReason}</p>
        {job.skillsMatched.length > 0 && <p className="mt-1 text-sm text-muted">Skills: {job.skillsMatched.join(", ")}</p>}
        {job.contactInfo && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span>Contact: <strong className="break-all">{job.contactInfo}</strong></span><CopyButton text={job.contactInfo} label="Copy contact" /></div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button onClick={() => setPitching(true)} className="btn"><Send size={16} />Draft direct pitch</button>
          <select aria-label={`Status of ${job.title}`} value={job.status} disabled={busy} onChange={(e) => run(() => api(`/api/opportunities/${job.id}`, "PATCH", { status: e.target.value }))} className="field w-auto font-medium">
            {OPPORTUNITY_STATUS_KEYS.map((s) => <option key={s} value={s}>{OPPORTUNITY_STATUSES[s]}</option>)}
          </select>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
      <DraftDialog title={`Pitch to ${job.company}`} endpoint="/api/ai/pitch" id={job.id} open={pitching} onClose={() => setPitching(false)} />
    </article>
  );
}
