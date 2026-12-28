import db from '../db.ts';
import { config } from '../config.ts';
import { founderSearchUrl } from '../lib/domain.ts';

type Channel = 'LINKEDIN_CONNECT' | 'LINKEDIN_DM';
const ACTIVE = `NOT c.do_not_contact AND c.outreach_stage <> 'REPLIED' AND co.status NOT IN ('REPLIED','INTERVIEW','ARCHIVED')`;
const FIELDS = `c.id, c.full_name, c.handle, c.role_title, c.linkedin_url, c.ai_linkedin_note, c.ai_followup_dm,
  c.pitch_source, co.name AS company, co.domain, co.buying_signal`;

async function doneToday(channel: Channel): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM outreach_logs WHERE channel = $1
    AND (executed_at AT TIME ZONE $2)::date = (NOW() AT TIME ZONE $2)::date`, [channel, config().defaultTimezone]);
  return rows[0]!.n;
}

/** Without a stored profile URL, open a people search instead of guessing one. */
const withUrl = (r: any) => ({
  ...r, exact_profile: !!r.linkedin_url,
  open_url: r.linkedin_url || (r.full_name
    ? `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${r.full_name} ${r.company}`)}` : founderSearchUrl(r.company))
});

export const linkedinOpenUrl = (r: { linkedin_url: string | null; full_name: string | null; company: string }): string => withUrl(r).open_url;

export async function dailyQueue() {
  const limit = config().linkedinPerDay;
  const [c, d] = await Promise.all([doneToday('LINKEDIN_CONNECT'), doneToday('LINKEDIN_DM')]);
  const [connects, dms] = await Promise.all([
    db.query(`SELECT ${FIELDS} FROM contacts c JOIN companies co ON co.id = c.company_id
      WHERE ${ACTIVE} AND c.ai_linkedin_note IS NOT NULL AND co.headcount_fit IS NOT FALSE
        AND NOT EXISTS (SELECT 1 FROM outreach_logs l WHERE l.contact_id = c.id AND l.channel = 'LINKEDIN_CONNECT')
      ORDER BY (c.linkedin_url IS NULL), (c.full_name IS NULL), co.headcount_fit DESC NULLS LAST, c.created_at, c.id LIMIT $1`, [Math.max(0, limit - c)]),
    db.query(`SELECT ${FIELDS}, c.li_dm_due_at FROM contacts c JOIN companies co ON co.id = c.company_id
      WHERE ${ACTIVE} AND c.li_dm_due_at <= NOW() AND c.ai_followup_dm IS NOT NULL ORDER BY c.li_dm_due_at, c.id LIMIT $1`, [Math.max(0, limit - d)])
  ]);
  return { limit, connects: { done: c, items: connects.rows.map(withUrl) }, dms: { done: d, items: dms.rows.map(withUrl) } };
}

export async function markSent(contactId: string, channel: Channel): Promise<boolean> {
  const action = channel === 'LINKEDIN_CONNECT' ? 'INITIAL' : 'FOLLOWUP_DAY3';
  const { rowCount } = await db.query(`INSERT INTO outreach_logs (contact_id, channel, action_type, delivery_status)
    SELECT id, $2, $3, 'SENT' FROM contacts WHERE id = $1 ON CONFLICT DO NOTHING`, [contactId, channel, action]);
  if (!rowCount) return false;
  if (channel === 'LINKEDIN_CONNECT') {
    await db.query(`UPDATE contacts SET li_dm_due_at = NOW() + INTERVAL '3 days', outreach_stage = 'LI_CONNECT_SENT' WHERE id = $1`, [contactId]);
    await db.query(`UPDATE companies SET status = 'OUTREACH_ACTIVE' WHERE status IN ('NEW','AUDITED','QUEUED') AND id = (SELECT company_id FROM contacts WHERE id = $1)`, [contactId]);
  } else await db.query('UPDATE contacts SET li_dm_due_at = NULL WHERE id = $1', [contactId]);
  return true;
}

/** Invitation not accepted yet: a DM can't be sent, so ask again in 3 days. */
export const snooze = (contactId: string) =>
  db.query(`UPDATE contacts SET li_dm_due_at = NOW() + INTERVAL '3 days' WHERE id = $1 AND li_dm_due_at IS NOT NULL`, [contactId]);
