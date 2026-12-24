import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from './ui.tsx';

export async function api<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const form = init.body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: init.body && !form ? { 'content-type': 'application/json' } : undefined,
    body: form ? (init.body as FormData) : init.body ? JSON.stringify(init.body) : undefined
  }).catch(() => { throw new Error('The server is not responding. Is npm start still running?'); });
  const data = await res.json().catch(() => ({}));
  // The job-board routes answer { success: false } where the outbound ones use the status code.
  if (!res.ok || data.success === false) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/** A write: refreshes every view when it succeeds, shows the error when it doesn't. */
export function useAction<V = void, R = any>(fn: (v: V) => Promise<R>, done?: string | ((r: R) => string)) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: r => { if (done) toast(typeof done === 'function' ? done(r) : done); return qc.invalidateQueries(); },
    onError: (e: Error) => { toast(e.message, true); void qc.invalidateQueries(); }
  });
}

export interface Contact {
  id: string; company_id: string; full_name: string | null; handle: string | null; profile_url: string | null; role_title: string | null;
  email: string | null; email_source: string | null; email_verified: boolean; linkedin_url: string | null; timezone: string | null;
  ai_email_subject: string | null; ai_email_body: string | null; ai_linkedin_note: string | null; ai_followup_dm: string | null;
  pitch_source: string | null; outreach_stage: string; email_queued_at: string | null; do_not_contact: boolean;
  /** What has already gone out to this person, oldest first. */
  sent: { channel: 'EMAIL' | 'LINKEDIN_CONNECT' | 'LINKEDIN_DM'; step: string; manual: boolean; at: string }[];
  open_url: string; exact_profile: boolean; gmail_body: string | null;
}
export interface Company {
  id: string; name: string; domain: string; headcount_range: string | null; headcount_fit: boolean | null; industry_niche: string | null;
  source: string; source_url: string | null; buying_signal: string | null; website_summary: string | null; mx_provider: string | null;
  has_mx: boolean | null; has_spf: boolean | null; dmarc_policy: string | null; dns_audit_hook: string | null; audited_at: string | null;
  status: string; contacts: Contact[]; country: string | null; linkedin_url: string | null;
  audit_line: string | null; audit_report: string | null; founder_search_url: string;
}
export interface Upcoming { contact_id: string; name: string | null; email: string; company: string; step: string; timezone: string; earliest: string }
export interface Unconfirmed { id: string; step: string; executed_at: string; smtp_response: string | null; full_name: string | null; handle: string | null; email: string | null; company: string }
export interface Scheduler {
  unconfirmed: Unconfirmed[];
  inbox: { configured: boolean; checkedAt: string | null; error: string | null };
  paused: boolean; pause_reason: string | null; breaker_open: boolean; blockers: string[]; bounce: { sent: number; bounced: number; rate: number };
  maxBounceRate: number; sentToday: number; dailyCap: number; nextSendAt: string | null; upcoming: Upcoming[]; upcomingTotal: number;
}
export interface Overview {
  companies: number; audited: number; dmarc_flaws: number; pitched: number; queued: number; replies: number; interviews: number; touches: number;
  learned: number; streak: number; scheduler: Scheduler; linkedin: { done: number; ready: number; limit: number };
}
export type Track = 'FDE_AI_Systems' | 'SEO_Marketing' | 'KumoMTA_Infra' | 'CRM_Data_Pipelines';
export interface Lesson {
  id: number; day_number: number; track: Track; topic_title: string; doc_url: string;
  video_url: string | null; practical_task: string; english_pitch_prompt: string; completed: boolean; user_notes: string;
  summary_notes: string[]; quiz: { q: string; options: string[]; answer: number; why: string } | null; seconds_spent: number;
}
export interface Nudge { id: string; full_name: string | null; handle: string | null; email: string; company: string; domain: string; sent_at: string; subject: string; body: string }
export interface Today {
  date: string; day: number; streak: number;
  learning: Pick<Lesson, 'id' | 'track' | 'topic_title' | 'completed' | 'seconds_spent'>[];
  emails: { done: number; target: number; cap: number; ready: number };
  linkedin: { done: number; target: number; ready: number; followUps: number };
  jobs: { done: number; target: number };
  nudges: Nudge[]; nudgesTotal: number;
  replies: { id: string; full_name: string | null; handle: string | null; email: string | null; company: string; replied_at: string }[];
  alerts: { breaker: string | null; unconfirmed: number };
}
export interface Job {
  id: number; job_title: string; company_name: string; location: string; source: string; posted_date: string | null; apply_link: string;
  apply_status: string | null; match_score: number; match_badge: string; match_profile: string; role_family: string; experience: string;
  job_type: string; full_time: boolean; remote_scope: string; india_friendly: boolean; matched: string[]; hiring_manager_url: string;
}
export interface InboxRow { kind: 'REPLY' | 'OPT_OUT' | 'AUTO' | 'BOUNCE'; subject: string; from_email: string; received_at: string; full_name: string | null; handle: string | null; email: string | null; company: string }
export interface LogRow {
  id: string; contact_id: string; channel: string; action_type: string; smtp_response: string | null; delivery_status: string; executed_at: string;
  full_name: string | null; handle: string | null; email: string | null; company: string; domain: string;
}
