import { FOLLOW_UP_AFTER_DAYS } from "@/modules/shared/constants";
import { formatDate } from "@/modules/shared/dates";

const DAY = 86_400_000;

type Tracked = { status: string; appliedAt: Date | null };

/** True for an application or pitch that was sent at least three days ago and has had no follow-up. */
export const isFollowUpDue = (job: Tracked, now = Date.now()) =>
  job.status === "APPLIED" && job.appliedAt !== null && now - new Date(job.appliedAt).getTime() >= FOLLOW_UP_AFTER_DAYS * DAY;

/** The oldest moment an application can have been sent and still not be due. */
export const followUpCutoff = (now = Date.now()) => new Date(now - FOLLOW_UP_AFTER_DAYS * DAY);

/** A polite two-line nudge. It states only what you did and when. */
export function followUpMessage(job: { title: string; company: string; roleType: string; appliedAt: Date | null }) {
  const when = job.appliedAt ? ` on ${formatDate(new Date(job.appliedAt))}` : " last week";
  if (job.roleType === "FREELANCE") {
    return `Hi, I am following up on the note I sent${when} about "${job.title}".\nIf the project is still open, I can share a short plan and start with a small first task this week.`;
  }
  return `Hi ${job.company} team, I applied for the ${job.title} role${when} and wanted to follow up.\nI am still very interested, and happy to share a short demo or any detail that helps your decision.`;
}
