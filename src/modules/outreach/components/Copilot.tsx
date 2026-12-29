"use client";

import { Check, ExternalLink, Play, RotateCw, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { CopyButton, ErrorText } from "@/modules/shared/components/ui";
import { formatDateTime } from "@/modules/shared/dates";
import { COMPANY_STATUSES, DAILY_TARGET, ELIGIBILITY, EMAIL_WORD_LIMIT, LINKEDIN_NOTE_LIMIT, LINKEDIN_STATUSES, TRACKS, wordCount, type CompanyStatusKey } from "@/modules/outreach/constants";
import { formatLocalSend } from "@/modules/outreach/schedule";
import type { CompanyWithDetail, LinkedInQueueItem } from "@/modules/outreach/service";

type Message = CompanyWithDetail["messages"][number];

/** Keeps the four bars live: the page re-reads the database every minute while the tab is visible. */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}

function Bar({ label, done, total = DAILY_TARGET, children }: { label: string; done: number; total?: number; children?: React.ReactNode }) {
  const complete = done >= total;
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm leading-snug font-semibold">{label}</p>
        {complete && <span className="chip shrink-0 bg-accent text-on-accent"><Check size={12} className="mr-1" />Completed</span>}
      </div>
      <p className="text-3xl leading-none font-bold tabular-nums">{done}<span className="text-lg font-semibold text-muted"> / {total}</span></p>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(done, total)} className="h-2 overflow-hidden rounded-full bg-sunken">
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.min(100, (done / total) * 100)}%` }} />
      </div>
      {children && <div className="mt-auto grid gap-1.5 text-sm text-muted">{children}</div>}
    </div>
  );
}

export type BoardProps = {
  today: { companiesCollected: number; emailsApproved: number; emailsSent: number; linkedinCompleted: number; followupsSent: number; repliesReceived: number; sendFailures: number };
  readyToApprove: number;
  nextSend: { at: Date; companyName: string; timezone: string; stepNumber: number } | null;
  collectorConfigured: boolean;
};

/** Today's four targets, with the two one-click actions. */
export function ProgressBoard({ today, readyToApprove, nextSend, collectorConfigured }: BoardProps) {
  const collect = useAction();
  const approve = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const runCollector = () => collect.run(async () => {
    await api("/api/jobs/trigger-n8n-sync", "POST");
    setNotice("The collector is running in n8n. New companies appear here in a minute or two.");
  });
  const approveAll = () => approve.run(async () => {
    const out = await api<{ approved: unknown[]; skipped: { companyName: string; reason: string }[] }>("/api/jobs/companies/approve-all-today", "POST");
    setNotice(`${out.approved.length} approved and scheduled.${out.skipped.length ? ` ${out.skipped.length} left out: ${out.skipped[0]!.companyName} (${out.skipped[0]!.reason})` : ""}`);
  });
  return (
    <section aria-label="Today's progress" className="mb-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Bar label="Leads collected (US / UK / EU / agencies)" done={today.companiesCollected}>
          <button onClick={runCollector} disabled={collect.busy || !collectorConfigured} title={collectorConfigured ? undefined : "Set N8N_WEBHOOK_BASE_URL and N8N_API_KEY in .env"} className="btn justify-self-start"><Play size={15} />{collect.busy ? "Starting…" : "Run collector now"}</button>
          {!collectorConfigured && <span>n8n is not connected yet. See docs/N8N_JOB_AUTOMATION_SETUP.md.</span>}
          <ErrorText>{collect.error}</ErrorText>
        </Bar>
        <Bar label="Pitches approved & scheduled" done={today.emailsApproved}>
          <button onClick={approveAll} disabled={approve.busy || readyToApprove === 0} className="btn btn-primary justify-self-start"><Check size={15} />{approve.busy ? "Approving…" : `Approve all ready drafts (${readyToApprove})`}</button>
          <ErrorText>{approve.error}</ErrorText>
        </Bar>
        <Bar label="Emails sent on time (timezone queue)" done={today.emailsSent}>
          <span>{nextSend ? <>Next: {nextSend.companyName}, {formatLocalSend(nextSend.at, nextSend.timezone)}. That is {formatDateTime(nextSend.at)} IST.</> : "Nothing is queued."}</span>
          {(today.followupsSent > 0 || today.sendFailures > 0) && <span>{today.followupsSent} follow-up{today.followupsSent === 1 ? "" : "s"} sent today{today.sendFailures > 0 && <span className="font-medium text-red">, {today.sendFailures} failed</span>}.</span>}
        </Bar>
        <Bar label="LinkedIn connections done" done={today.linkedinCompleted}>
          <span>By hand, from the LinkedIn queue below. Nothing clicks LinkedIn for you, so your account stays safe.</span>
        </Bar>
      </div>
      {notice && <p role="status" className="mt-3 rounded-lg bg-sunken px-3 py-2 text-sm">{notice}</p>}
    </section>
  );
}

const TRACK_TONE: Record<string, string> = { startup_fulltime: "", startup_retainer: "bg-accent-soft text-accent", agency_whitelabel: "bg-ink text-page", live_social_signal: "bg-accent-soft text-accent" };

function CompanyHeader({ company, right }: { company: CompanyWithDetail; right?: React.ReactNode }) {
  const contact = company.contacts[0];
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-lg leading-snug font-bold break-words">
          <a href={`https://${company.websiteUrl}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{company.companyName}</a>{" "}
          <span className="text-sm font-normal text-muted">{company.websiteUrl}</span>
        </h3>
        <p className="mt-0.5 text-sm text-muted">
          {[company.roleTitle, contact ? `${contact.fullName || "Contact"}${contact.role ? `, ${contact.role}` : ""}` : "No contact yet", contact?.workEmail ? `${contact.workEmail} (${contact.emailVerificationStatus.replace("_", " ")})` : null].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className={`chip ${TRACK_TONE[company.targetTrack]}`}>{TRACKS[company.targetTrack]}</span>
          <span className="chip">{company.region}</span>
          <span className="chip">{ELIGIBILITY[company.remoteEligibility]}</span>
          {company.daysOpen != null && <span className="chip">Open {company.daysOpen} days</span>}
          {company.jobUrl && <a href={company.jobUrl} target="_blank" rel="noopener noreferrer" className="chip hover:underline">Listing<ExternalLink size={11} className="ml-1" aria-label="(opens in a new tab)" /></a>}
        </div>
      </div>
      {right}
    </div>
  );
}

/** One email with its counters. Saving checks the same rules the AI is held to. */
function EmailEditor({ message, label, withNote = false, loomUrl }: { message: Message; label: string; withNote?: boolean; loomUrl?: string | null }) {
  const { run, busy, error } = useAction();
  const [subject, setSubject] = useState(message.subjectLine);
  const [body, setBody] = useState(message.emailBody);
  const [note, setNote] = useState(message.linkedinConnectionNote);
  const [loom, setLoom] = useState(loomUrl ?? "");
  const words = wordCount(body);
  const tooLong = words >= EMAIL_WORD_LIMIT;
  const noteTooLong = note.length > LINKEDIN_NOTE_LIMIT;
  const dirty = subject.trim() !== message.subjectLine || body.trim() !== message.emailBody || (withNote && (note.trim() !== message.linkedinConnectionNote || loom.trim() !== (loomUrl ?? "")));
  const save = () => run(() => api(`/api/jobs/messages/${message.id}`, "PATCH", { subjectLine: subject, emailBody: body, ...(withNote ? { linkedinConnectionNote: note, loomVideoUrl: loom.trim() } : {}) }));
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-semibold">{label}: subject<input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} className="field font-normal" /></label>
      <textarea aria-label={`${label}: body`} rows={withNote ? 7 : 4} value={body} onChange={(e) => setBody(e.target.value)} className="field leading-relaxed" />
      <p className={`-mt-1 text-right text-xs font-medium tabular-nums ${tooLong ? "text-red" : "text-muted"}`}>{words} words (keep it under {EMAIL_WORD_LIMIT})</p>
      {withNote && (
        <>
          <label className="grid gap-1 text-sm font-semibold">LinkedIn connection note<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="field leading-relaxed font-normal" /></label>
          <p className={`-mt-1 text-right text-xs font-medium tabular-nums ${noteTooLong ? "text-red" : "text-muted"}`}>{note.length} of {LINKEDIN_NOTE_LIMIT} characters</p>
          <label className="grid gap-1 text-sm font-semibold">60-second Loom link (optional)<input type="url" value={loom} onChange={(e) => setLoom(e.target.value)} placeholder="https://www.loom.com/share/…" className="field font-normal" /></label>
        </>
      )}
      {dirty && <div><button onClick={save} disabled={busy || tooLong || noteTooLong || !body.trim() || !subject.trim()} className="btn">{busy ? "Saving…" : "Save changes"}</button></div>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function useCompanyStatus(companyId: string) {
  const action = useAction();
  const set = (status: CompanyStatusKey, notes?: string) => action.run(() => api(`/api/jobs/companies/${companyId}/status`, "PATCH", { status, notes }));
  return { ...action, set };
}

/** A company whose drafts are waiting for a yes. Edit, attach a Loom, approve or skip. */
export function ReadyCard({ company }: { company: CompanyWithDetail }) {
  const approve = useAction();
  const status = useCompanyStatus(company.id);
  const [first, ...followUps] = company.messages;
  const hasEmail = Boolean(company.contacts[0]?.workEmail);
  return (
    <article className="card grid gap-4 p-5">
      <CompanyHeader company={company} />
      <p className="rounded-lg bg-sunken px-3 py-2 text-sm">{company.siteAuditInsight ? <><span className="font-semibold">Site finding: </span>{company.siteAuditInsight}</> : "No site finding, so the pitch leaves the tip out."}</p>
      {first && <EmailEditor key={first.updatedAt.toString()} message={first} label="Email 1" withNote loomUrl={company.loomVideoUrl} />}
      {followUps.length > 0 && (
        <details className="rounded-lg border border-line px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold">Follow-ups: day 3 and day 7</summary>
          <div className="mt-3 grid gap-4">{followUps.map((m) => <EmailEditor key={`${m.id}:${m.updatedAt.toString()}`} message={m} label={`Email ${m.stepNumber}`} />)}</div>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => approve.run(() => api(`/api/jobs/companies/${company.id}/approve`, "POST"))} disabled={approve.busy || !hasEmail} title={hasEmail ? undefined : "No work email. Use the LinkedIn queue for this one."} className="btn btn-primary"><Send size={15} />{approve.busy ? "Scheduling…" : "Approve & schedule"}</button>
        <button onClick={() => status.set("skipped")} disabled={status.busy} className="btn">Skip</button>
        {!hasEmail && <span className="text-sm text-muted">No work email yet: LinkedIn only.</span>}
      </div>
      <ErrorText>{approve.error ?? status.error}</ErrorText>
    </article>
  );
}

const MESSAGE_TONE: Record<string, string> = { sent: "bg-accent text-on-accent", scheduled: "bg-accent-soft text-accent", failed: "bg-red text-page", cancelled: "", approved: "", draft: "" };
const STEP_NAME: Record<number, string> = { 1: "First pitch", 2: "Day 3 follow-up", 3: "Day 7 part-time offer" };

function StepRow({ message, timezone }: { message: Message; timezone: string }) {
  const retry = useAction();
  const when = message.sentAt ? `sent ${formatDateTime(message.sentAt)} IST`
    : message.status === "scheduled" && message.scheduledSendAt ? `${formatLocalSend(message.scheduledSendAt, timezone)} · ${formatDateTime(message.scheduledSendAt)} IST`
      : message.status === "approved" ? "scheduled when the first email goes out" : "";
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      <span className={`chip ${MESSAGE_TONE[message.status]}`}>{message.status}</span>
      <span className="font-medium">{STEP_NAME[message.stepNumber]}</span>
      <span className="text-muted">{when}</span>
      {message.status === "failed" && (
        <>
          <span className="text-red">{message.errorMessage}</span>
          <button onClick={() => retry.run(() => api(`/api/jobs/messages/${message.id}`, "PATCH", { retry: true }))} disabled={retry.busy} className="btn min-h-8 px-2.5"><RotateCw size={14} />Retry</button>
        </>
      )}
      <ErrorText>{retry.error}</ErrorText>
    </li>
  );
}

function StatusChip({ company }: { company: CompanyWithDetail }) {
  return <span className="chip shrink-0 bg-accent-soft text-accent tabular-nums">{COMPANY_STATUSES[company.status]} · {company.progressPercent}%</span>;
}

/** A company that is approved or mid-sequence: when each email goes out, and the button that stops them. */
export function ScheduledCard({ company }: { company: CompanyWithDetail }) {
  const status = useCompanyStatus(company.id);
  return (
    <article className="card grid gap-3 p-5">
      <CompanyHeader company={company} right={<StatusChip company={company} />} />
      <div role="progressbar" aria-label={`${company.companyName} pipeline progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={company.progressPercent} className="h-1.5 overflow-hidden rounded-full bg-sunken">
        <div className="h-full rounded-full bg-accent" style={{ width: `${company.progressPercent}%` }} />
      </div>
      <ul className="divide-y divide-line">{company.messages.map((m) => <StepRow key={m.id} message={m} timezone={company.timezone} />)}</ul>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => status.set("replied")} disabled={status.busy} className="btn">They replied: stop follow-ups</button>
        <button onClick={() => { if (window.confirm(`Stop all emails to ${company.companyName}?`)) void status.set("skipped"); }} disabled={status.busy} className="btn">Stop & skip</button>
      </div>
      <ErrorText>{status.error}</ErrorText>
    </article>
  );
}

/** One person in today's LinkedIn list. The button copies the note and opens the profile; you paste and send it yourself. */
export function LinkedInCard({ contact }: { contact: LinkedInQueueItem }) {
  const { run, busy, error } = useAction();
  const [copied, setCopied] = useState(false);
  const message = contact.company.messages[0];
  const waiting = contact.linkedinStatus !== "pending";
  const text = waiting ? message?.linkedinFollowupDm ?? "" : message?.linkedinConnectionNote ?? "";
  const set = (status: string) => run(() => api(`/api/jobs/contacts/${contact.id}/linkedin-progress`, "PATCH", { status }));
  const copyAndOpen = async () => {
    // The profile opens first: browsers only allow a new tab straight from the click.
    if (contact.linkedinUrl) window.open(contact.linkedinUrl, "_blank", "noopener,noreferrer");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // The text is on screen and the Copy button below still works.
    }
  };
  return (
    <article className="card grid gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-bold break-words">{contact.fullName || "Someone"} <span className="font-normal text-muted">at {contact.company.companyName}</span></h3>
          <p className="mt-0.5 text-sm text-muted">{[contact.role, contact.company.roleTitle].filter(Boolean).join(" · ")}</p>
        </div>
        <span className={`chip shrink-0 ${waiting ? "bg-accent-soft text-accent" : ""}`}>{LINKEDIN_STATUSES[contact.linkedinStatus]}</span>
      </div>
      <p className="rounded-lg bg-sunken px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap">{text || "No note was drafted for this contact."}</p>
      <p className="-mt-2 text-right text-xs text-muted tabular-nums">{waiting ? "Follow-up DM, for after they accept" : `${text.length} of ${LINKEDIN_NOTE_LIMIT} characters`}</p>
      <div className="flex flex-wrap items-center gap-2">
        {contact.linkedinUrl
          ? <button onClick={copyAndOpen} className="btn btn-primary"><ExternalLink size={15} /><span aria-live="polite">{copied ? "Copied. Paste it on LinkedIn" : waiting ? "Copy DM & open LinkedIn" : "Copy note & open LinkedIn"}</span></button>
          : <CopyButton text={text} label="Copy" />}
        {!waiting && <button onClick={() => set("connection_sent")} disabled={busy} className="btn"><Check size={15} />Done</button>}
        {contact.linkedinStatus === "connection_sent" && <button onClick={() => set("connected")} disabled={busy} className="btn">They accepted</button>}
        {waiting && <button onClick={() => set("dm_sent")} disabled={busy} className="btn"><Check size={15} />DM sent</button>}
        {waiting && <button onClick={() => set("replied")} disabled={busy} className="btn">They replied</button>}
      </div>
      <ErrorText>{error}</ErrorText>
    </article>
  );
}

/** A company that answered. Record the interview or the outcome, with notes. */
export function ReplyCard({ company }: { company: CompanyWithDetail }) {
  const status = useCompanyStatus(company.id);
  const [notes, setNotes] = useState(company.notes);
  const closed = company.status === "completed_closed";
  return (
    <article className="card grid gap-3 p-5">
      <CompanyHeader company={company} right={<StatusChip company={company} />} />
      <p className="text-sm text-muted">{[company.repliedAt && `Replied ${formatDateTime(company.repliedAt)}`, company.completedAt && `closed ${formatDateTime(company.completedAt)}`].filter(Boolean).join(", ")}</p>
      <label className="grid gap-1 text-sm font-semibold">Notes<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="What they said, call time, outcome" className="field font-normal" /></label>
      <div className="flex flex-wrap gap-2">
        {company.status === "replied" && <button onClick={() => status.set("interview_booked", notes)} disabled={status.busy} className="btn btn-primary">Interview booked</button>}
        {!closed && <button onClick={() => status.set("completed_closed", notes)} disabled={status.busy} className="btn">Close with outcome</button>}
        {notes.trim() !== company.notes && <button onClick={() => status.set(company.status, notes)} disabled={status.busy} className="btn">Save notes</button>}
      </div>
      <ErrorText>{status.error}</ErrorText>
    </article>
  );
}

const founderSearch = (company: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} (founder OR CEO OR CTO OR owner)`)}`;

/** A collected company with no contact yet. Find the founder yourself and the drafts are written on save. */
export function NeedsContactCard({ company }: { company: CompanyWithDetail }) {
  const { run, busy, error } = useAction();
  const status = useCompanyStatus(company.id);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    await run(() => api(`/api/jobs/companies/${company.id}/contact`, "POST", { contact: { fullName: value("fullName"), role: value("role"), workEmail: value("workEmail") || null, linkedinUrl: value("linkedinUrl") || null, emailVerificationStatus: "unverified" } }));
  }
  return (
    <article className="card grid gap-3 p-5">
      <CompanyHeader company={company} />
      <form onSubmit={submit} className="grid gap-3 text-sm font-semibold sm:grid-cols-2">
        <label className="grid gap-1">Name<input name="fullName" maxLength={120} placeholder="Sam Lee" className="field font-normal" /></label>
        <label className="grid gap-1">Role<input name="role" maxLength={120} placeholder="Founder, CTO, Head of Delivery" className="field font-normal" /></label>
        <label className="grid gap-1">Work email<input name="workEmail" type="email" maxLength={254} className="field font-normal" /></label>
        <label className="grid gap-1">LinkedIn profile link<input name="linkedinUrl" type="url" placeholder="https://www.linkedin.com/in/…" className="field font-normal" /></label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <button disabled={busy} className="btn btn-primary">{busy ? "Writing the drafts…" : "Save contact & write drafts"}</button>
          <a href={founderSearch(company.companyName)} target="_blank" rel="noopener noreferrer" className="btn">Find the founder<ExternalLink size={13} aria-label="(opens in a new tab)" /></a>
          <button type="button" onClick={() => status.set("skipped")} disabled={status.busy} className="btn">Skip</button>
        </div>
      </form>
      <ErrorText>{error ?? status.error}</ErrorText>
    </article>
  );
}
