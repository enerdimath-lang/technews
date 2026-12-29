"use client";

import { Check, ExternalLink, FileText, Mail, Play, RotateCw, Search, Send, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, copyText, useAction } from "@/modules/shared/components/client";
import { CopyButton, ErrorText } from "@/modules/shared/components/ui";
import { formatDateTime } from "@/modules/shared/dates";
import { COMPANY_STATUSES, DAILY_TARGET, ELIGIBILITY, EMAIL_WORD_MAX, EMAIL_WORD_MIN, emailCore, LINKEDIN_NOTE_LIMIT, LINKEDIN_STATUSES, TRACKS, wordCount, type CompanyStatusKey } from "@/modules/outreach/constants";
import { normalizeLinkedinUrl } from "@/modules/outreach/domain";
import { fitTone } from "@/modules/outreach/fit.shared";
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

const FIT_TONE = { high: "bg-green text-page", medium: "bg-amber text-page", low: "bg-red text-page", none: "" } as const;

/** How well the role matches your profile, from 0 to 100. Hover or focus it for the one-sentence reason. */
export function FitBadge({ score, reason }: { score: number | null; reason: string }) {
  return <span title={reason || "No role or job description to score yet."} className={`chip tabular-nums ${FIT_TONE[fitTone(score)]}`}>{score === null ? "Fit not scored" : `Fit ${score}`}</span>;
}

/** Opens the one-page resume built for this company's role from your master profile. */
function TailorResumeLink({ companyId }: { companyId: string }) {
  return <a href={`/resume/${companyId}`} target="_blank" rel="noopener noreferrer" className="chip hover:underline"><FileText size={11} className="mr-1" />Tailor resume<span className="sr-only"> (opens in a new tab)</span></a>;
}

/** The saved profile link as one that opens: https is added when it is missing. Null when there is no usable link. */
const profileLink = (raw: string | null | undefined) => normalizeLinkedinUrl(raw) ?? (/^https?:\/\//i.test(raw ?? "") ? raw! : null);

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
          <FitBadge score={company.fitScore} reason={company.fitReason} />
          <span className={`chip ${TRACK_TONE[company.targetTrack]}`}>{TRACKS[company.targetTrack]}</span>
          <span className="chip">{company.region}</span>
          <span className="chip">{ELIGIBILITY[company.remoteEligibility]}</span>
          {company.daysOpen != null && <span className="chip">Open {company.daysOpen} days</span>}
          {company.jobUrl && <a href={company.jobUrl} target="_blank" rel="noopener noreferrer" className="chip hover:underline">Listing<ExternalLink size={11} className="ml-1" aria-label="(opens in a new tab)" /></a>}
          <TailorResumeLink companyId={company.id} />
          {profileLink(contact?.linkedinUrl) && <a href={profileLink(contact?.linkedinUrl)!} target="_blank" rel="noopener noreferrer" className="chip hover:underline">LinkedIn profile<ExternalLink size={11} className="ml-1" aria-label="(opens in a new tab)" /></a>}
        </div>
        {company.fitReason && <p className="mt-1.5 text-sm text-muted">{company.fitReason}</p>}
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
  // The greeting and the sign-off are not counted.
  const words = wordCount(emailCore(body));
  const tooLong = words < EMAIL_WORD_MIN || words > EMAIL_WORD_MAX;
  const noteTooLong = note.length > LINKEDIN_NOTE_LIMIT;
  const dirty = subject.trim() !== message.subjectLine || body.trim() !== message.emailBody || (withNote && (note.trim() !== message.linkedinConnectionNote || loom.trim() !== (loomUrl ?? "")));
  const save = () => run(() => api(`/api/jobs/messages/${message.id}`, "PATCH", { subjectLine: subject, emailBody: body, ...(withNote ? { linkedinConnectionNote: note, loomVideoUrl: loom.trim() } : {}) }));
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-semibold">{label}: subject<input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} className="field font-normal" /></label>
      <textarea aria-label={`${label}: body`} rows={withNote ? 13 : 11} value={body} onChange={(e) => setBody(e.target.value)} className="field leading-relaxed" />
      <p className={`-mt-1 text-right text-xs font-medium tabular-nums ${tooLong ? "text-red" : "text-muted"}`}>{words} words, not counting the greeting and sign-off (keep it between {EMAIL_WORD_MIN} and {EMAIL_WORD_MAX})</p>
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

/** Addresses at the company's own domain that its notes already list, such as "support@acme.com" found on the website. */
const notedEmails = (notes: string, domain: string) => [...new Set((notes.toLowerCase().match(/[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+/g) ?? []).map((e) => e.replace(/\.+$/, "")).filter((e) => e.endsWith(`@${domain}`) || e.endsWith(`.${domain}`)))].slice(0, 4);

/** For a contact with no address: type one in, or take one the scraper already saw on the company's website. Saving rewrites the drafts. */
function AddEmail({ company }: { company: CompanyWithDetail }) {
  const { run, busy, error } = useAction();
  const [email, setEmail] = useState("");
  const save = (workEmail: string) => run(() => api(`/api/jobs/companies/${company.id}/email`, "PUT", { workEmail }));
  const noted = notedEmails(company.notes, company.websiteUrl);
  return (
    <div className="grid gap-2">
      <form onSubmit={(e) => { e.preventDefault(); void save(email); }} className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">No work email yet: LinkedIn only.</span>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} placeholder={`name@${company.websiteUrl}`} aria-label={`Work email for ${company.companyName}`} className="field min-h-9 w-56 py-1" />
        <button disabled={busy || !email.trim()} className="btn min-h-9 px-3">{busy ? "Saving…" : "Save"}</button>
      </form>
      {noted.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
          Seen on their website:
          {noted.map((e) => <button key={e} type="button" onClick={() => save(e)} disabled={busy} className="chip border border-line hover:bg-accent-soft">Use {e}</button>)}
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Sending by hand: copy the pitch, or open it ready to send in Gmail or your mail app. "Sent by hand" then stops the scheduler from sending it again. */
function ManualSend({ company, to, subject, body }: { company: CompanyWithDetail; to: string; subject: string; body: string }) {
  const { run, busy, error } = useAction();
  const query = `su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const sent = () => { if (window.confirm(`Record the first email to ${company.companyName} as sent by hand? The scheduler will not send it, and the follow-ups stay as drafts.`)) void run(() => api(`/api/jobs/companies/${company.id}/sent-by-hand`, "POST")); };
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <span>Or send it yourself:</span>
        <CopyButton text={body} label="Copy pitch" />
        <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&${query}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-ink"><Mail size={14} />Open in Gmail</a>
        <a href={`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} className="underline underline-offset-4 hover:text-ink">Open in mail app</a>
        <button type="button" onClick={sent} disabled={busy} className="underline underline-offset-4 hover:text-ink disabled:opacity-60">{busy ? "Saving…" : "I sent it by hand"}</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** A company whose drafts are waiting for a yes. Edit, attach a Loom, approve or skip. */
export function ReadyCard({ company, portfolioLine = "" }: { company: CompanyWithDetail; /** What is added under the first email when it is sent, or "". */ portfolioLine?: string }) {
  const approve = useAction();
  const status = useCompanyStatus(company.id);
  const [first, ...followUps] = company.messages;
  const hasEmail = Boolean(company.contacts[0]?.workEmail);
  return (
    <article className="card grid gap-4 p-5">
      <CompanyHeader company={company} />
      {company.notes && <p className="rounded-lg border border-line px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-line text-muted">{company.notes}</p>}
      <p className="rounded-lg bg-sunken px-3 py-2 text-sm">{company.siteAuditInsight ? <><span className="font-semibold">Site finding: </span>{company.siteAuditInsight}</> : "No site finding, so the pitch leaves the tip out."}</p>
      {first && <EmailEditor key={first.updatedAt.toString()} message={first} label="Email 1" withNote loomUrl={company.loomVideoUrl} />}
      {portfolioLine && <p className="-mt-2 text-sm break-all text-muted">Added under email 1 when it is sent: <span className="text-ink">{portfolioLine}</span></p>}
      {followUps.length > 0 && (
        <details className="rounded-lg border border-line px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold">Follow-ups: day 3 and day 7</summary>
          <div className="mt-3 grid gap-4">{followUps.map((m) => <EmailEditor key={`${m.id}:${m.updatedAt.toString()}`} message={m} label={`Email ${m.stepNumber}`} />)}</div>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => approve.run(() => api(`/api/jobs/companies/${company.id}/approve`, "POST"))} disabled={approve.busy || !hasEmail} title={hasEmail ? undefined : "No work email. Use the LinkedIn queue for this one."} className="btn btn-primary"><Send size={15} />{approve.busy ? "Scheduling…" : "Approve & schedule"}</button>
        <button onClick={() => status.set("skipped")} disabled={status.busy} className="btn">Skip</button>
      </div>
      {!hasEmail && company.contacts[0] && <AddEmail company={company} />}
      {hasEmail && first && <ManualSend company={company} to={company.contacts[0]!.workEmail!} subject={first.subjectLine} body={`${first.emailBody}${portfolioLine ? `\n\n${portfolioLine}` : ""}${company.loomVideoUrl ? `\n\n60-sec walkthrough: ${company.loomVideoUrl}` : ""}`} />}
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
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const message = contact.company.messages[0];
  const profile = profileLink(contact.linkedinUrl);
  const waiting = contact.linkedinStatus !== "pending";
  const text = waiting ? message?.linkedinFollowupDm ?? "" : message?.linkedinConnectionNote ?? "";
  const set = (status: string) => run(() => api(`/api/jobs/contacts/${contact.id}/linkedin-progress`, "PATCH", { status }));
  const copyAndOpen = async () => {
    // The note is copied first, while this tab still has focus; a tab that has lost focus may not write to the clipboard.
    const ok = await copyText(text);
    setCopied(ok ? "copied" : "failed");
    setTimeout(() => setCopied("idle"), 4000);
    // The profile opens only once the note is safely on the clipboard. If the browser blocks the new tab, "Open profile" is a plain link.
    if (ok && profile) window.open(profile, "_blank", "noopener,noreferrer");
  };
  return (
    <article className="card grid gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-bold break-words">{profile ? <a href={profile} target="_blank" rel="noopener noreferrer" className="underline decoration-line underline-offset-4 hover:decoration-ink">{contact.fullName || "Someone"}</a> : contact.fullName || "Someone"} <span className="font-normal text-muted">at {contact.company.companyName}</span></h3>
          <p className="mt-0.5 text-sm text-muted">{[contact.role, contact.company.roleTitle].filter(Boolean).join(" · ")}</p>
        </div>
        <span className={`chip shrink-0 ${waiting ? "bg-accent-soft text-accent" : ""}`}>{LINKEDIN_STATUSES[contact.linkedinStatus]}</span>
      </div>
      <div className="-mt-1 flex flex-wrap gap-1.5"><FitBadge score={contact.company.fitScore} reason={contact.company.fitReason} /><TailorResumeLink companyId={contact.company.id} /></div>
      <p className="rounded-lg bg-sunken px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap">{text || "No note was drafted for this contact."}</p>
      <p className="-mt-2 text-right text-xs text-muted tabular-nums">{waiting ? "Follow-up DM, for after they accept" : `${text.length} of ${LINKEDIN_NOTE_LIMIT} characters`}</p>
      <div className="flex flex-wrap items-center gap-2">
        {profile && <button onClick={copyAndOpen} disabled={!text} className="btn btn-primary"><ExternalLink size={15} />{waiting ? "Copy DM & open LinkedIn" : "Copy note & open LinkedIn"}</button>}
        <CopyButton text={text} label={waiting ? "Copy DM" : "Copy note"} />
        {profile && <a href={profile} target="_blank" rel="noopener noreferrer" className="btn">Open profile<ExternalLink size={13} aria-label="(opens in a new tab)" /></a>}
        <span role="status" className={`text-sm font-semibold ${copied === "failed" ? "text-red" : "text-green"}`}>{copied === "copied" ? "Copied ✓ Paste it on LinkedIn" : copied === "failed" ? "Could not copy. Select the text above and copy it." : ""}</span>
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

/** Shown when saved drafts no longer pass the copy rules, for example after the rules changed. One press writes them again. */
export function RewriteDraftsButton({ broken }: { broken: number }) {
  const { run, busy, error } = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const start = () => run(async () => {
    const out = await api<{ rewritten: number; failed: string[] }>("/api/jobs/companies/rewrite-drafts", "POST");
    setNotice(`${out.rewritten} rewritten.${out.failed.length ? ` Could not rewrite: ${out.failed.join(", ")}.` : ""}`);
  });
  return (
    <div className="mb-5 grid gap-2 rounded-lg bg-sunken px-3 py-3 text-sm">
      <p>{broken} {broken === 1 ? "company has" : "companies have"} drafts in an older style that the current rules refuse (greeting by first name, {EMAIL_WORD_MIN} to {EMAIL_WORD_MAX} words, signed off by name).</p>
      <div><button onClick={start} disabled={busy} className="btn btn-primary"><RotateCw size={15} />{busy ? "Rewriting… this can take a few minutes" : "Rewrite these drafts"}</button></div>
      {notice && <p role="status">{notice}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

type CsvResult = { rowsRead: number; created?: number; withContact?: number; withEmail?: number; waitingForContact?: number; duplicates?: number; guessedEmailsDropped: number; skippedCount: number; skipped: { line: number; reason: string }[]; columns: Record<string, string> };

/** Uploads an exported list. Companies already in the pipeline are skipped, and an address the file marks as guessed is left out. */
export function CsvImport() {
  const { run, busy, error } = useAction();
  const [source, setSource] = useState("manual");
  const [result, setResult] = useState<CsvResult | null>(null);
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setResult(null);
    await run(async () => {
      if (file.size > 450_000) throw new Error("That file is larger than 450 KB. Split it and import it in parts.");
      setResult(await api<CsvResult>("/api/jobs/companies/import-csv", "POST", { csv: await file.text(), source }));
    });
    // The same file can be chosen again after a fix.
    input.value = "";
  }
  return (
    <details className="mb-5 rounded-lg border border-line px-3 py-2">
      <summary className="cursor-pointer text-sm font-semibold"><Upload size={14} className="mr-1.5 inline" />Import CSV (Apollo / Wellfound / YC)</summary>
      <div className="mt-3 grid gap-3 text-sm">
        <p className="text-muted">The file needs a company name and a website column. Name, title, email and LinkedIn columns are read when they are there. One contact per company is kept, the first 200 rows are read, and an address the file marks as guessed, extrapolated or unverified is left out.</p>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Where the file is from" value={source} onChange={(e) => setSource(e.target.value)} className="field w-auto">
            <option value="manual">Apollo or another list</option>
            <option value="wellfound">Wellfound</option>
            <option value="yc_workatastartup">YC</option>
          </select>
          <input type="file" accept=".csv,text/csv" onChange={upload} disabled={busy} aria-label="CSV file" className="text-sm file:mr-2 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium" />
          {busy && <span role="status">Importing… the site check runs for each new company.</span>}
        </div>
        {result && (
          <div role="status" className="rounded-lg bg-sunken px-3 py-2">
            <p>{result.created ?? 0} new {(result.created ?? 0) === 1 ? "company" : "companies"} from {result.rowsRead} read: {result.withEmail ?? 0} with an email, {(result.withContact ?? 0) - (result.withEmail ?? 0)} LinkedIn only, {result.waitingForContact ?? 0} waiting for a contact. {result.duplicates ?? 0} were already in the pipeline.{result.guessedEmailsDropped > 0 && ` ${result.guessedEmailsDropped} guessed or unverified ${result.guessedEmailsDropped === 1 ? "address was" : "addresses were"} left out.`}</p>
            {result.skippedCount > 0 && <p className="mt-1 text-muted">{result.skippedCount} skipped. {result.skipped.slice(0, 3).map((s) => `Line ${s.line}: ${s.reason}`).join(" ")}</p>}
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </details>
  );
}

const SOURCE_NAME = { website: "their website", github: "their GitHub profile", search: "a web search" } as const;

/** Looks again for a real address for contacts that have none: the website, the company's GitHub profile, then a web search. */
export function FindEmailsButton({ without }: { without: number }) {
  const { run, busy, error } = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const start = () => run(async () => {
    const out = await api<{ checked: number; added: { companyName: string; workEmail: string; emailSource: keyof typeof SOURCE_NAME | null }[] }>("/api/jobs/companies/find-emails", "POST");
    setNotice(out.added.length ? `Found ${out.added.length} of ${out.checked}: ${out.added.map((a) => `${a.workEmail} (${a.emailSource ? SOURCE_NAME[a.emailSource] : "public page"})`).join(", ")}. Read the note on each card before you approve.` : `Checked ${out.checked}. No printed address was found, so they stay LinkedIn only. Nothing was guessed.`);
  });
  return (
    <div className="mb-5 grid gap-2 rounded-lg bg-sunken px-3 py-3 text-sm">
      <p>{without} {without === 1 ? "company has" : "companies have"} a founder but no email address, so {without === 1 ? "it" : "they"} can only be reached on LinkedIn.</p>
      <div><button onClick={start} disabled={busy} className="btn"><Search size={15} />{busy ? "Looking… this can take a minute" : "Look again for real emails"}</button></div>
      {notice && <p role="status">{notice}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Updates every unsent connection note to the current wording. */
export function RewriteNotesButton() {
  const { run, busy, error } = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const start = () => run(async () => {
    const out = await api<{ checked: number; rewritten: number }>("/api/jobs/contacts/rewrite-linkedin-notes", "POST");
    setNotice(out.rewritten ? `${out.rewritten} of ${out.checked} notes rewritten.` : "Every note is already in the current wording.");
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button onClick={start} disabled={busy} className="btn"><RotateCw size={15} />{busy ? "Rewriting…" : "Rewrite LinkedIn notes"}</button>
      {notice && <span role="status" className="text-sm text-muted">{notice}</span>}
      <ErrorText>{error}</ErrorText>
    </span>
  );
}

type AutoEnrichResult = { checked: number; enriched: { companyName: string; workEmail: string | null }[]; stillWaiting: { companyName: string; reason: string }[]; remaining: number };

/** Looks up founders and addresses for every waiting company from public pages: the YC listing and the company's own website. No address is ever guessed. */
export function AutoEnrichButton({ waiting }: { waiting: number }) {
  const { run, busy, error } = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const start = () => run(async () => {
    setNotice(null);
    const out = await api<AutoEnrichResult>("/api/jobs/companies/auto-enrich", "POST");
    const withEmail = out.enriched.filter((e) => e.workEmail).length;
    setNotice([
      `Found a contact for ${out.enriched.length} of ${out.checked}: ${withEmail} with an email printed on their website, ${out.enriched.length - withEmail} for LinkedIn only.`,
      out.stillWaiting.length ? `${out.stillWaiting.length} still need one, for example ${out.stillWaiting[0]!.companyName}: ${out.stillWaiting[0]!.reason}` : "",
      out.remaining > out.stillWaiting.length ? "Press again for the rest." : "",
    ].filter(Boolean).join(" "));
  });
  return (
    <div className="mb-4 grid gap-2">
      <div><button onClick={start} disabled={busy || waiting === 0} className="btn btn-primary"><Search size={15} />{busy ? "Looking up founders… this can take a few minutes" : `Auto-enrich waiting companies (${waiting})`}</button></div>
      {notice && <p role="status" className="rounded-lg bg-sunken px-3 py-2 text-sm">{notice}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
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
        <label className="grid gap-1">LinkedIn profile link<input name="linkedinUrl" type="text" inputMode="url" autoComplete="off" placeholder="linkedin.com/in/…" className="field font-normal" /></label>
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
