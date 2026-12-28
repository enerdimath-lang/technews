"use client";

import { AtSign, BellRing, ExternalLink, Globe, Send, Users } from "lucide-react";
import { useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { DraftDialog } from "@/modules/shared/components/DraftDialog";
import { CopyButton, Dialog, ErrorText } from "@/modules/shared/components/ui";
import type { Opportunity } from "@/generated/prisma/client";
import { COMPANY_SIZES, OPPORTUNITY_STATUSES, OPPORTUNITY_STATUS_KEYS, ROLE_TYPES, type OpportunityStatusKey } from "@/modules/shared/constants";
import { formatDate } from "@/modules/shared/dates";
import { LinkedInNoteButton } from "@/modules/linkedin/components/Connections";
import { followUpMessage } from "@/modules/opportunities/followup";
import { lookupLinks } from "@/modules/opportunities/lookup";
import { TARGET_SOURCE, targetById } from "@/integrations/target-startups";

/** For a freelance lead, "applied" means the pitch was sent. */
const statusLabel = (status: OpportunityStatusKey, freelance: boolean) => (status === "APPLIED" && freelance ? "Pitch sent" : OPPORTUNITY_STATUSES[status]);

export function OpportunityCard({ job, due = false }: { job: Omit<Opportunity, "description">; due?: boolean }) {
  const { run, busy, error } = useAction();
  const [pitching, setPitching] = useState(false);
  const [nudging, setNudging] = useState(false);
  const small = job.companySizeTag === "SMALL_STARTUP";
  const freelance = job.roleType === "FREELANCE";
  const setStatus = (status: OpportunityStatusKey) => run(() => api(`/api/opportunities/${job.id}`, "PATCH", { status }));
  const markFollowedUp = async () => { if (await setStatus("FOLLOW_UP")) setNudging(false); };
  const nudge = followUpMessage(job);
  const target = job.source === TARGET_SOURCE ? targetById(job.id) : null;
  const lookup = lookupLinks(job.company, job.url, target ? target.domain : undefined);
  const lookupLink = "inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-[13px] font-medium text-muted hover:bg-sunken hover:text-ink";

  return (
    <article className={`card flex gap-3 p-4 sm:gap-5 sm:p-5 ${due ? "border-amber" : ""}`}>
      <div className="w-16 shrink-0 text-center">
        <p className={`text-2xl leading-none font-bold tabular-nums ${job.matchScore >= 75 ? "text-accent" : job.matchScore >= 50 ? "" : "text-muted"}`}>{job.matchScore}%</p>
        <p className="mt-1 text-xs text-muted">fit score</p>
      </div>
      <div className="min-w-0 flex-1">
        {due && <p className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-amber px-2 py-0.5 text-xs font-bold text-surface"><BellRing size={13} />Follow Up Today</p>}
        <h3 title={job.title} className="line-clamp-2 text-lg leading-snug font-bold break-words">
          {job.url ? (
            <a href={job.url} target="_blank" rel="noopener" className="hover:underline">{job.title}<ExternalLink size={14} className="ml-1.5 inline text-muted" aria-label="(opens in a new tab)" /></a>
          ) : job.title}
        </h3>
        <p className="mt-0.5 text-muted">
          {job.company}, via {job.source}, {formatDate(job.postedAt)}
          {job.appliedAt && <>. {freelance ? "Pitch sent" : "Applied"} {formatDate(job.appliedAt)}</>}
          {job.followedUpAt && <>, followed up {formatDate(job.followedUpAt)}</>}
        </p>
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
          {due
            ? <button onClick={() => setNudging(true)} className="btn btn-primary"><BellRing size={16} />Write follow-up</button>
            : <button onClick={() => setPitching(true)} className="btn"><Send size={16} />Draft pitch</button>}
          <LinkedInNoteButton opportunityId={job.id} company={job.company} />
          <select aria-label={`Status of ${job.title}`} value={job.status} disabled={busy} onChange={(e) => setStatus(e.target.value as OpportunityStatusKey)} className="field w-auto font-medium">
            {OPPORTUNITY_STATUS_KEYS.map((s) => <option key={s} value={s}>{statusLabel(s, freelance)}</option>)}
          </select>
          {job.status === "NEW" && <button disabled={busy} onClick={() => setStatus("APPLIED")} className="btn">{freelance ? "Mark pitch sent" : "Mark applied"}</button>}
        </div>
        <nav aria-label={`Find a contact at ${job.company}`} className="mt-3 flex flex-wrap items-center gap-1.5">
          {job.url && <a href={job.url} target="_blank" rel="noopener noreferrer" className={lookupLink}><ExternalLink size={13} />{target ? "Open careers page" : "Open listing"}</a>}
          {lookup.hunter && <a href={lookup.hunter} target="_blank" rel="noopener noreferrer" title={`Email pattern and public contacts for ${lookup.domain}`} className={lookupLink}><AtSign size={13} />Find emails (Hunter)</a>}
          <a href={lookup.linkedin} target="_blank" rel="noopener noreferrer" title="Engineering managers and recruiters at this company" className={lookupLink}><Users size={13} />Find people (LinkedIn)</a>
          {lookup.website && <a href={lookup.website} target="_blank" rel="noopener noreferrer" title={lookup.domain ?? undefined} className={lookupLink}><Globe size={13} />Company website</a>}
        </nav>
        <ErrorText>{error}</ErrorText>
      </div>
      <DraftDialog drawer title={`${freelance ? "Pitch" : "Application note"}: ${job.company}`} endpoint="/api/ai/pitch" id={job.id} open={pitching} onClose={() => setPitching(false)} />
      <Dialog title={`Follow up with ${job.company}`} open={nudging} onClose={() => setNudging(false)}>
        <p className="text-muted">A short, polite nudge. Change anything that is not exactly true, then send it yourself.</p>
        <NudgeText key={nudge} initial={nudge} />
        <ErrorText>{error}</ErrorText>
        <div className="mt-4"><button disabled={busy} onClick={markFollowedUp} className="btn btn-primary">I sent it: mark as Follow-Up</button></div>
      </Dialog>
    </article>
  );
}

function NudgeText({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  return (
    <>
      <textarea aria-label="Follow-up message" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="field mt-3 leading-relaxed" />
      <div className="mt-2"><CopyButton text={text} label="Copy message" /></div>
    </>
  );
}
