/** Names, labels and limits of the Global Job & Retainer Copilot. No server-only imports, so client components can use it. */

export const TRACKS = {
  startup_fulltime: "Full-time role",
  startup_retainer: "Part-time retainer",
  agency_whitelabel: "Agency white-label",
  live_social_signal: "Live hiring signal",
} as const;
export type TrackKey = keyof typeof TRACKS;
export const TRACK_KEYS = Object.keys(TRACKS) as [TrackKey, ...TrackKey[]];

export const REGION_KEYS = ["US", "UK", "EU", "GLOBAL"] as const;
export type RegionKey = (typeof REGION_KEYS)[number];

export const ELIGIBILITY = {
  worldwide_confirmed: "Worldwide remote",
  contractor_friendly: "Contractor friendly",
  eor_signal: "Hires through an EOR",
  check_required: "Check location rules",
} as const;
export type EligibilityKey = keyof typeof ELIGIBILITY;
export const ELIGIBILITY_KEYS = Object.keys(ELIGIBILITY) as [EligibilityKey, ...EligibilityKey[]];

export const SOURCE_KEYS = ["yc_workatastartup", "wellfound", "greenhouse_lever", "agency_directory", "x_twitter_signal", "funding_news", "producthunt", "manual"] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];

export const COMPANY_STATUSES = {
  discovered: "Discovered",
  enriched: "Contact found",
  draft_ready: "Ready to approve",
  approved: "Approved",
  sent_initial: "First email sent",
  followup_1_sent: "Follow-up 1 sent",
  followup_2_sent: "Follow-up 2 sent",
  replied: "Replied",
  interview_booked: "Interview booked",
  completed_closed: "Closed",
  skipped: "Skipped",
} as const;
export type CompanyStatusKey = keyof typeof COMPANY_STATUSES;
export const COMPANY_STATUS_KEYS = Object.keys(COMPANY_STATUSES) as [CompanyStatusKey, ...CompanyStatusKey[]];

export const EMAIL_VERIFICATION_KEYS = ["verified", "likely_valid", "unverified", "bounced"] as const;
export type EmailVerificationKey = (typeof EMAIL_VERIFICATION_KEYS)[number];

export const LINKEDIN_STATUSES = {
  pending: "To do",
  connection_sent: "Request sent",
  connected: "Connected",
  dm_sent: "DM sent",
  replied: "Replied",
} as const;
export type LinkedInStatusKey = keyof typeof LINKEDIN_STATUSES;
export const LINKEDIN_STATUS_KEYS = Object.keys(LINKEDIN_STATUSES) as [LinkedInStatusKey, ...LinkedInStatusKey[]];

export type MessageStatusKey = "draft" | "approved" | "scheduled" | "sent" | "failed" | "cancelled";

/** New companies emailed, and LinkedIn requests sent by hand, per IST day. Small on purpose: it keeps the Gmail and LinkedIn accounts safe. */
export const DAILY_TARGET = 20;
/** Every email of a day, follow-ups included. */
export const DAILY_SEND_CAP = 60;
/** The name every email is signed with. */
export const SENDER_NAME = "Divya";
/** The last two lines of every email. */
export const EMAIL_SIGN_OFF = `Best,\n${SENDER_NAME}`;
/** An email's own text, without the greeting and the sign-off, has between this many words. */
export const EMAIL_WORD_MIN = 40;
export const EMAIL_WORD_MAX = 65;
/** LinkedIn allows 300 characters on a connection note; 220 keeps it short enough to read on a phone. */
export const LINKEDIN_NOTE_LIMIT = 220;
/** A role open this long gets the part-time interim retainer pitch. */
export const RETAINER_AFTER_DAYS = 30;
/** Days after the first email. */
export const FOLLOWUP_1_DAYS = 3;
export const FOLLOWUP_2_DAYS = 7;
/** Emails are spaced this many minutes apart. */
export const SEND_GAP_MINUTES = [3, 8] as const;
/** The target company's local morning, in minutes after midnight: 9:00 to 11:30. */
export const SEND_WINDOW = { start: 9 * 60, end: 11 * 60 + 30 } as const;
/** An email that was due inside the window may still go out this many minutes after it closes. */
export const SEND_GRACE_MINUTES = 20;

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** True for an opening line such as "Hi Sam," or "Hi Acme team,". */
export const isGreeting = (line: string) => /^Hi \S.{0,80},$/.test(line.trim());
/** True when the email ends with the sign-off. */
export const hasSignOff = (body: string) => body.trimEnd().replace(/\r\n/g, "\n").endsWith(`\n${EMAIL_SIGN_OFF}`);

/** The email without its greeting line and its sign-off: the part the word limit counts. */
export function emailCore(body: string) {
  const lines = body.replace(/\r\n/g, "\n").trim().split("\n");
  if (isGreeting(lines[0] ?? "")) lines.shift();
  let text = lines.join("\n").trim();
  if (text === EMAIL_SIGN_OFF) return "";
  if (text.endsWith(`\n${EMAIL_SIGN_OFF}`)) text = text.slice(0, -EMAIL_SIGN_OFF.length);
  return text.trim();
}
