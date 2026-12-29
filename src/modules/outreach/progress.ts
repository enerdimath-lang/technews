import { DAILY_TARGET, FOLLOWUP_1_DAYS, FOLLOWUP_2_DAYS, type CompanyStatusKey, type MessageStatusKey } from "@/modules/outreach/constants";
import { followUpSlot } from "@/modules/outreach/schedule";

/** How far along the pipeline each status is. Skipped is 0: nothing was done and nothing will be. */
export const STATUS_PROGRESS: Record<CompanyStatusKey, number> = {
  discovered: 10,
  enriched: 25,
  draft_ready: 40,
  approved: 50,
  sent_initial: 60,
  followup_1_sent: 70,
  followup_2_sent: 80,
  replied: 85,
  interview_booked: 95,
  completed_closed: 100,
  skipped: 0,
};

export const progressFor = (status: CompanyStatusKey) => STATUS_PROGRESS[status];

/** Statuses in which emails are still going out, so a reply has something to stop. */
export const SENDING_STATUSES: CompanyStatusKey[] = ["approved", "sent_initial", "followup_1_sent", "followup_2_sent"];
/** Statuses after which nothing more is ever sent. */
export const FINAL_STATUSES: CompanyStatusKey[] = ["replied", "interview_booked", "completed_closed", "skipped"];
/** Message statuses that have not gone out yet and can still be stopped. */
export const PENDING_MESSAGE_STATUSES: MessageStatusKey[] = ["draft", "approved", "scheduled"];

type Message = { id: string; stepNumber: number; status: MessageStatusKey };

const STEP_STATUS: Record<number, CompanyStatusKey> = { 1: "sent_initial", 2: "followup_1_sent", 3: "followup_2_sent" };
const STEP_TIMESTAMP = { 1: "initialSentAt", 2: "followup1SentAt", 3: "followup2SentAt" } as const;

export type SentPlan = {
  /** Null when the company already replied or was closed: the email is recorded, the status stays. */
  company: { status: CompanyStatusKey; progressPercent: number; timestamp: (typeof STEP_TIMESTAMP)[1 | 2 | 3] } | null;
  /** Follow-ups to put on the calendar, with their send times. */
  schedule: { id: string; scheduledSendAt: Date }[];
};

/**
 * What changes when n8n reports an email as sent. The first email puts both follow-ups
 * on the calendar (day 3 and day 7, in the company's local morning); later steps only move the status.
 */
export function planSent(input: { stepNumber: number; companyStatus: CompanyStatusKey; timezone: string; sentAt: Date; messages: Message[] }, random: () => number = Math.random): SentPlan {
  const status = STEP_STATUS[input.stepNumber];
  if (!status) throw new Error(`Unknown step ${input.stepNumber}`);
  const closed = FINAL_STATUSES.includes(input.companyStatus);
  // A late report for an earlier step must not move a company backwards.
  const forward = progressFor(status) > progressFor(input.companyStatus);
  const company = closed || !forward ? null : { status, progressPercent: progressFor(status), timestamp: STEP_TIMESTAMP[input.stepNumber as 1 | 2 | 3] };
  const schedule = input.stepNumber !== 1 || closed ? [] : input.messages
    .filter((m) => m.stepNumber > 1 && m.status === "approved")
    .map((m) => ({ id: m.id, scheduledSendAt: followUpSlot(input.sentAt, m.stepNumber === 2 ? FOLLOWUP_1_DAYS : FOLLOWUP_2_DAYS, input.timezone, random) }));
  return { company, schedule };
}

/** A reply stops everything that has not gone out yet. Sent, failed and already-cancelled messages are left as they are. */
export function planReply(messages: Message[]) {
  return {
    company: { status: "replied" as const, progressPercent: progressFor("replied") },
    cancel: messages.filter((m) => PENDING_MESSAGE_STATUSES.includes(m.status)).map((m) => m.id),
  };
}

export type DayCounts = { companiesCollected: number; emailsEnriched: number; emailsApproved: number; emailsSent: number; followupsSent: number; linkedinCompleted: number; repliesReceived: number; sendFailures: number };

/** A day is complete when all four daily targets are met; a failed send marks it as needing a look until then. */
export function runStatusFor(counts: DayCounts): "running" | "completed" | "partial_error" {
  const done = [counts.companiesCollected, counts.emailsApproved, counts.emailsSent, counts.linkedinCompleted].every((n) => n >= DAILY_TARGET);
  return done ? "completed" : counts.sendFailures > 0 ? "partial_error" : "running";
}
