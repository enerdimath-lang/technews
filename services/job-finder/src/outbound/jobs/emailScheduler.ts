import cron from 'node-cron';
import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import db from '../db.ts';
import log from '../lib/log.ts';
import { config, sendBlockers, sender } from '../config.ts';
import { inSendWindow, nextWindow } from '../lib/sendWindow.ts';
import { isTimezone } from '../lib/domain.ts';
import { inboxIsFresh, inboxStatus } from './inboxWatcher.ts';

export type Step = 'INITIAL' | 'FOLLOWUP_DAY3' | 'FOLLOWUP_DAY7';
interface Due {
  id: string; company_id: string; full_name: string | null; email: string; timezone: string | null; step: Step; due_at: Date;
  ai_email_subject: string; ai_email_body: string; ai_followup_dm: string | null; first_message_id: string | null; company: string; domain: string;
}

const MAX_DEFERRALS = 3;

/**
 * Every email step still owed, follow-ups first. $1 = horizon: steps due by then.
 * Reads outreach_logs, not outreach_stage, so LinkedIn activity on the same
 * contact can't hide or duplicate an email.
 */
const DUE_SQL = `
  WITH s AS (
    SELECT c.*, co.name AS company, co.domain,
      i.executed_at AS t0, i.smtp_message_id AS first_message_id, d3.executed_at AS t3
    FROM contacts c JOIN companies co ON co.id = c.company_id
    LEFT JOIN outreach_logs i  ON i.contact_id  = c.id AND i.channel  = 'EMAIL' AND i.action_type  = 'INITIAL'       AND i.delivery_status  IN ('SENDING','SENT','BOUNCED','REPLIED')
    LEFT JOIN outreach_logs d3 ON d3.contact_id = c.id AND d3.channel = 'EMAIL' AND d3.action_type = 'FOLLOWUP_DAY3' AND d3.delivery_status IN ('SENDING','SENT','BOUNCED','REPLIED')
    WHERE c.email IS NOT NULL AND c.email_verified AND c.email_source <> 'guessed'
      AND c.ai_email_subject IS NOT NULL AND c.ai_email_body IS NOT NULL
      AND NOT c.do_not_contact AND c.outreach_stage <> 'REPLIED'
      AND co.status NOT IN ('REPLIED','INTERVIEW','ARCHIVED')
      -- Anything sent by hand is followed up by hand: its replies land in another mailbox.
      AND NOT EXISTS (SELECT 1 FROM outreach_logs b WHERE b.contact_id = c.id AND b.channel = 'EMAIL' AND (b.manual OR b.delivery_status IN ('SENDING','BOUNCED','REPLIED')))
  ), due AS (
    SELECT s.*, 'INITIAL' AS step, email_queued_at AS due_at FROM s WHERE t0 IS NULL AND email_queued_at IS NOT NULL
    UNION ALL
    SELECT s.*, 'FOLLOWUP_DAY3', t0 + INTERVAL '3 days' FROM s WHERE t0 IS NOT NULL AND t3 IS NULL AND ai_followup_dm IS NOT NULL
    UNION ALL
    SELECT s.*, 'FOLLOWUP_DAY7', GREATEST(t0 + INTERVAL '7 days', t3 + INTERVAL '3 days') FROM s WHERE t3 IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM outreach_logs d7 WHERE d7.contact_id = s.id AND d7.channel = 'EMAIL' AND d7.action_type = 'FOLLOWUP_DAY7' AND d7.delivery_status IN ('SENDING','SENT','BOUNCED','REPLIED'))
  )
  SELECT * FROM due WHERE due_at <= $1
    AND (SELECT count(*) FROM outreach_logs x WHERE x.contact_id = due.id AND x.channel = 'EMAIL' AND x.action_type = due.step AND x.delivery_status = 'DEFERRED') < ${MAX_DEFERRALS}
    AND NOT EXISTS (SELECT 1 FROM outreach_logs x WHERE x.contact_id = due.id AND x.delivery_status = 'DEFERRED' AND x.executed_at > $1::timestamptz - INTERVAL '1 hour')
  ORDER BY (step = 'INITIAL'), due_at, created_at, id LIMIT 1000`; // the tie-break keeps the order the same on every run

export async function dueEmails(by: Date): Promise<Due[]> {
  return (await db.query<Due>(DUE_SQL, [by])).rows;
}

const tzOf = (c: { timezone: string | null }) => (isTimezone(c.timezone) ? c.timezone : config().defaultTimezone);

export async function sentToday(now = new Date()): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`
    SELECT count(*)::int AS n FROM outreach_logs
    WHERE channel = 'EMAIL' AND delivery_status IN ('SENDING','SENT','BOUNCED','REPLIED')
      AND (executed_at AT TIME ZONE $1)::date = ($2::timestamptz AT TIME ZONE $1)::date`, [config().defaultTimezone, now]);
  return rows[0]!.n;
}

/** Last 100 sends since the breaker was last reset. */
export async function bounceStats(): Promise<{ sent: number; bounced: number; rate: number }> {
  const { rows: [r] } = await db.query(`
    SELECT count(*)::int AS sent, (count(*) FILTER (WHERE delivery_status = 'BOUNCED'))::int AS bounced FROM (
      SELECT delivery_status FROM outreach_logs
      WHERE channel = 'EMAIL' AND NOT manual AND delivery_status IN ('SENT','BOUNCED','REPLIED')
        AND executed_at >= (SELECT breaker_since FROM outbound_state WHERE id = 1)
      ORDER BY executed_at DESC LIMIT 100) t`);
  return { ...r, rate: r.sent ? r.bounced / r.sent : 0 };
}

export async function pause(reason: string, breaker = false): Promise<void> {
  await db.query('UPDATE outbound_state SET paused = TRUE, pause_reason = $1, breaker_open = breaker_open OR $2 WHERE id = 1', [reason, breaker]);
}

/** Resuming after a trip starts a fresh window; otherwise it would re-trip at once. */
export async function resume(): Promise<string[]> {
  const blockers = await sendBlockers();
  if (blockers.length) return blockers;
  await db.query(`UPDATE outbound_state SET paused = FALSE, pause_reason = NULL,
    breaker_since = CASE WHEN breaker_open THEN NOW() ELSE breaker_since END, breaker_open = FALSE WHERE id = 1`);
  return [];
}

async function checkBreaker(): Promise<void> {
  const { sent, bounced, rate } = await bounceStats();
  const max = config().maxBounceRate;
  if (rate > max) {
    await pause(`Bounce rate ${(rate * 100).toFixed(1)}% (${bounced} of the last ${sent}) is over the ${max * 100}% limit.`, true);
    log.error({ sent, bounced }, '[outbound] circuit breaker opened');
  }
}

/** Bounce from the relay, a webhook, or the dashboard. */
export async function recordBounce(m: { messageId?: string | undefined; email?: string | undefined; contactId?: string | undefined; response?: string | undefined }): Promise<boolean> {
  const { rows } = await db.query<{ contact_id: string }>(`
    UPDATE outreach_logs SET delivery_status = 'BOUNCED', smtp_response = COALESCE($4, smtp_response)
    WHERE id = (SELECT l.id FROM outreach_logs l JOIN contacts c ON c.id = l.contact_id
      WHERE l.channel = 'EMAIL' AND l.delivery_status IN ('SENDING','SENT')
        AND (l.smtp_message_id = $1 OR lower(c.email) = lower($2) OR c.id = $3::uuid)
      ORDER BY (l.smtp_message_id = $1) DESC NULLS LAST, l.executed_at DESC LIMIT 1)
    RETURNING contact_id`, [m.messageId ?? null, m.email ?? null, m.contactId ?? null, m.response ?? null]);
  if (!rows[0]) return false;
  await db.query('UPDATE contacts SET email_verified = FALSE, email_queued_at = NULL WHERE id = $1', [rows[0].contact_id]);
  await checkBreaker();
  return true;
}

/** messageIds: the emails a reply names, so the right one is marked. */
export async function recordReply(contactId: string, at = new Date(), messageIds: string[] = []): Promise<void> {
  await db.query(`UPDATE contacts SET outreach_stage = 'REPLIED', email_queued_at = NULL, li_dm_due_at = NULL, replied_at = COALESCE(replied_at, $2) WHERE id = $1`, [contactId, at]);
  await db.query(`UPDATE outreach_logs SET delivery_status = 'REPLIED' WHERE id =
    (SELECT id FROM outreach_logs WHERE contact_id = $1 AND (delivery_status = 'SENT' OR (delivery_status = 'SENDING' AND smtp_message_id = ANY($2::text[])))
     ORDER BY COALESCE(smtp_message_id = ANY($2::text[]), FALSE) DESC, executed_at DESC LIMIT 1)`, [contactId, messageIds]);
  await db.query(`UPDATE companies SET status = 'REPLIED' WHERE status <> 'INTERVIEW' AND id = (SELECT company_id FROM contacts WHERE id = $1)`, [contactId]);
}

/**
 * A send whose outcome nobody knows: the connection dropped, or the app stopped,
 * after the email was handed over. A row younger than five minutes with no error
 * may still be on its way, so it is left alone.
 */
const UNCONFIRMED = `l.channel = 'EMAIL' AND l.delivery_status = 'SENDING' AND (l.smtp_response IS NOT NULL OR l.executed_at < NOW() - INTERVAL '5 minutes')`;

export async function unconfirmed() {
  return (await db.query(`SELECT l.id, l.contact_id, l.action_type AS step, l.executed_at, l.smtp_response, c.full_name, c.handle, c.email, co.name AS company
    FROM outreach_logs l JOIN contacts c ON c.id = l.contact_id JOIN companies co ON co.id = c.company_id
    WHERE ${UNCONFIRMED} ORDER BY l.executed_at`)).rows;
}

/** "It did arrive": the follow-ups carry on, counted from the day it was sent. */
export async function markEmailSent(logId: string): Promise<boolean> {
  const { rowCount } = await db.query(`
    WITH l AS (UPDATE outreach_logs l SET delivery_status = 'SENT', smtp_response = 'Marked as sent by you' WHERE l.id = $1 AND ${UNCONFIRMED} RETURNING l.contact_id),
    c AS (UPDATE contacts SET email_queued_at = NULL, outreach_stage = CASE WHEN outreach_stage = 'REPLIED' THEN outreach_stage ELSE 'EMAIL_SENT' END
      WHERE id IN (SELECT contact_id FROM l) RETURNING company_id),
    co AS (UPDATE companies SET status = 'OUTREACH_ACTIVE' WHERE id IN (SELECT company_id FROM c) AND status IN ('NEW','AUDITED','QUEUED'))
    SELECT 1 FROM l`, [logId]);
  return !!rowCount;
}

/** "It did not arrive": frees the step, so the scheduler sends it again under the usual rules. */
export async function sendEmailAgain(logId: string): Promise<'queued' | 'gone' | 'not allowed'> {
  const { rows: [r] } = await db.query<{ allowed: boolean }>(`
    SELECT (NOT c.do_not_contact AND c.outreach_stage <> 'REPLIED' AND co.status NOT IN ('REPLIED','INTERVIEW','ARCHIVED')
      AND c.email IS NOT NULL AND c.email_verified AND c.email_source <> 'guessed') AS allowed
    FROM outreach_logs l JOIN contacts c ON c.id = l.contact_id JOIN companies co ON co.id = c.company_id WHERE l.id = $1 AND ${UNCONFIRMED}`, [logId]);
  if (!r) return 'gone';
  if (!r.allowed) return 'not allowed';
  const { rowCount } = await db.query(`
    WITH l AS (UPDATE outreach_logs l SET delivery_status = 'FAILED', smtp_response = 'Not delivered, sent again by you. ' || COALESCE(l.smtp_response, '')
      WHERE l.id = $1 AND ${UNCONFIRMED} RETURNING l.contact_id, l.action_type),
    c AS (UPDATE contacts SET email_queued_at = COALESCE(email_queued_at, NOW()) WHERE id IN (SELECT contact_id FROM l WHERE action_type = 'INITIAL'))
    SELECT 1 FROM l`, [logId]);
  return rowCount ? 'queued' : 'gone';
}

export async function compose(c: Pick<Due, 'step' | 'full_name' | 'ai_email_subject' | 'ai_email_body' | 'ai_followup_dm' | 'company'>) {
  const me = await sender(), cfg = config();
  const hi = c.full_name ? `Hi ${c.full_name.trim().split(/\s+/)[0]},` : 'Hi there,';
  const main = c.step === 'INITIAL' ? c.ai_email_body : c.step === 'FOLLOWUP_DAY3' ? c.ai_followup_dm!
    : `${hi}\n\nLast note from me. If backend or email infrastructure work comes up at ${c.company}, I'd be glad to help, and a short reply any time is enough to pick this back up.`;
  const footer = [me.name, me.linkedin, cfg.postalAddress].filter(Boolean).join('\n');
  return {
    subject: c.step === 'INITIAL' ? c.ai_email_subject : `Re: ${c.ai_email_subject}`,
    text: `${main}\n\nBest,\n${footer}\n\nIf this isn't relevant, reply "no" and I won't write again.`
  };
}

let ticking = false;

/** One scheduler step: sends at most one email. Returns what it did, for logs and tests. */
export async function tick(now = new Date()): Promise<string> {
  if (ticking) return 'busy';
  ticking = true;
  try {
    const { rows: [st] } = await db.query('SELECT * FROM outbound_state WHERE id = 1');
    await db.query(`UPDATE contacts SET outreach_stage = 'FOLLOWUP_DUE' WHERE id = ANY($1::uuid[]) AND outreach_stage = 'EMAIL_SENT'`,
      [(await dueEmails(now)).filter(d => d.step !== 'INITIAL').map(d => d.id)]);
    if (st.paused) return 'paused';
    if (st.next_send_at && now < st.next_send_at) return 'waiting';
    const blockers = await sendBlockers();
    if (blockers.length) { await pause(blockers.join('. ')); return 'blocked'; }
    if (await sentToday(now) >= config().dailyEmailCap) return 'cap reached';
    const pick = async (initialOnly = false) => (await dueEmails(now)).find(d => (!initialOnly || d.step === 'INITIAL') && inSendWindow(now, tzOf(d)));
    let next = await pick();
    // Never follow up on someone whose answer may be waiting unread.
    if (next && next.step !== 'INITIAL' && config().imap.host) next = await pick(!await inboxIsFresh());
    if (!next) return 'nothing due';
    return await sendOne(next, now);
  } finally { ticking = false; }
}

async function sendOne(d: Due, now: Date): Promise<string> {
  const cfg = config();
  const messageId = `<${randomUUID()}@${cfg.fromEmail.split('@')[1]}>`;
  const claim = await db.query<{ id: string }>(`
    INSERT INTO outreach_logs (contact_id, channel, action_type, smtp_message_id, delivery_status, executed_at)
    VALUES ($1,'EMAIL',$2,$3,'SENDING',$4) ON CONFLICT DO NOTHING RETURNING id`, [d.id, d.step, messageId, now]);
  const logId = claim.rows[0]?.id;
  if (!logId) return 'already claimed';

  const jitter = cfg.jitterMinMs + Math.random() * (cfg.jitterMaxMs - cfg.jitterMinMs);
  await db.query('UPDATE outbound_state SET next_send_at = $1 WHERE id = 1', [new Date(now.getTime() + jitter)]);

  const finish = (status: string, response: string) =>
    db.query('UPDATE outreach_logs SET delivery_status = $2, smtp_response = $3 WHERE id = $1', [logId, status, response.slice(0, 500)]);
  const { subject, text } = await compose(d);
  const transport = nodemailer.createTransport({
    host: cfg.smtp.host, port: cfg.smtp.port, secure: cfg.smtp.secure,
    ...(cfg.smtp.user && { auth: { user: cfg.smtp.user, pass: cfg.smtp.pass } }),
    connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000
  });
  try {
    const info = await transport.sendMail({
      from: { name: (await sender()).name, address: cfg.fromEmail }, to: d.email, subject, text, messageId,
      ...(cfg.replyTo && { replyTo: cfg.replyTo }),
      ...(d.step !== 'INITIAL' && d.first_message_id && { inReplyTo: d.first_message_id, references: d.first_message_id }),
      headers: { 'List-Unsubscribe': `<mailto:${cfg.replyTo || cfg.fromEmail}?subject=unsubscribe>` }
    });
    await finish('SENT', info.response);
    await db.query(`UPDATE contacts SET outreach_stage = 'EMAIL_SENT', email_queued_at = NULL WHERE id = $1`, [d.id]);
    await db.query(`UPDATE companies SET status = 'OUTREACH_ACTIVE' WHERE id = $1 AND status IN ('NEW','AUDITED','QUEUED')`, [d.company_id]);
    log.info({ to: d.domain, step: d.step }, '[outbound] email sent');
    return 'sent';
  } catch (err: any) {
    const response = err.response || err.message;
    const code: number = err.responseCode ?? 0;
    // Only a verdict on this recipient or message counts against the contact.
    const aboutRecipient = err.command === 'RCPT TO' || err.command === 'DATA';
    if (aboutRecipient && code >= 500) {
      await recordBounce({ messageId, response });
      return 'bounced';
    }
    if (code >= 400 && code < 500 && err.code !== 'EAUTH') {
      await finish('DEFERRED', response);
      return 'deferred';
    }
    const neverSent = ['EAUTH', 'EENVELOPE', 'EDNS', 'ETLS'].includes(err.code) || /^connect |getaddrinfo|greeting|connection timeout/i.test(err.message);
    if (!neverSent) {
      // The relay may have accepted it. Leave the claim in place: never risk a double send.
      await db.query('UPDATE outreach_logs SET smtp_response = $2 WHERE id = $1', [logId, `Outcome unknown: ${response}`]);
    } else await finish('FAILED', response);
    await pause(`The mail server connection failed: ${response}`);
    log.error({ err: response }, '[outbound] SMTP failure, sending paused');
    return 'failed';
  } finally { transport.close(); }
}

export async function schedulerStatus(now = new Date()) {
  const c = config();
  const [{ rows: [st] }, bounce, sent, blockers, due, inbox, stuck] = await Promise.all([
    db.query('SELECT paused, pause_reason, breaker_open, next_send_at FROM outbound_state WHERE id = 1'),
    bounceStats(), sentToday(now), sendBlockers(), dueEmails(new Date(now.getTime() + 7 * 86400_000)), inboxStatus(), unconfirmed()
  ]);
  const from = st.next_send_at && st.next_send_at > now ? st.next_send_at as Date : now;
  const cache = new Map<string, Date>();
  const upcoming = due.map(d => {
    const base = d.due_at > from ? d.due_at : from;
    const key = `${tzOf(d)}|${base.getTime()}`;
    if (!cache.has(key)) cache.set(key, nextWindow(base, tzOf(d)));
    return { contact_id: d.id, name: d.full_name, email: d.email, company: d.company, step: d.step, timezone: tzOf(d), earliest: cache.get(key)! };
  }).sort((a, b) => a.earliest.getTime() - b.earliest.getTime());
  return {
    ...st, inbox, unconfirmed: stuck, blockers, bounce, maxBounceRate: c.maxBounceRate, sentToday: sent, dailyCap: c.dailyEmailCap,
    nextSendAt: upcoming[0]?.earliest ?? null, upcoming: upcoming.slice(0, 25), upcomingTotal: upcoming.length
  };
}

export function startScheduler(): void {
  // Every minute; tick() itself enforces the window, jitter, cap and breaker.
  cron.schedule('* * * * *', () => {
    tick().catch(err => log.error({ err: err.message }, '[outbound] scheduler tick failed'));
  });
}
