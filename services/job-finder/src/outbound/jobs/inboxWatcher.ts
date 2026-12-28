import cron from 'node-cron';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import db from '../db.ts';
import log from '../lib/log.ts';
import { config } from '../config.ts';
import { isAutomatic, isOptOut, readBounce, type Kind } from '../lib/classify.ts';
import { recordBounce, recordReply } from './emailScheduler.ts';

const FIRST_LOOK_DAYS = 14;
const MAX_BYTES = 2 * 1024 * 1024;

/** Which contact a message belongs to: by thread, or by an address we wrote to earlier. */
async function findContact(refs: string[], from: string, at: Date): Promise<string | null> {
  const { rows } = await db.query<{ contact_id: string }>(`
    SELECT l.contact_id FROM outreach_logs l JOIN contacts c ON c.id = l.contact_id
    WHERE l.channel = 'EMAIL' AND l.delivery_status IN ('SENDING','SENT','BOUNCED','REPLIED')
      AND (l.smtp_message_id = ANY($1::text[]) OR (lower(c.email) = $2 AND l.executed_at <= $3::timestamptz + INTERVAL '10 minutes'))
    ORDER BY (l.smtp_message_id = ANY($1::text[])) DESC, l.executed_at DESC LIMIT 1`, [refs, from.toLowerCase(), at]);
  return rows[0]?.contact_id ?? null;
}

/** Acts on one full message. Returns what it was, or null when it is not about our outreach. */
export async function processMessage(raw: Buffer, receivedAt = new Date()): Promise<Kind | null> {
  const m = await simpleParser(raw);
  const from = m.from?.value[0]?.address?.toLowerCase() ?? '';
  if (from && from === config().fromEmail) return null; // our own copy
  const bounce = readBounce(m, raw.toString('latin1'));
  const refs = bounce ? bounce.messageIds : [m.inReplyTo ?? '', ...[m.references ?? []].flat()].filter(Boolean);
  const contactId = await findContact(refs, bounce ? bounce.recipient : from, receivedAt);
  if (!contactId) return null;
  if (bounce && !bounce.failed) return 'DELAYED'; // the server is still trying

  const text = m.text ?? '';
  const kind: Kind = bounce ? 'BOUNCE' : isAutomatic(m) ? 'AUTO' : isOptOut(m.subject ?? '', text) ? 'OPT_OUT' : 'REPLY';
  const id = m.messageId ?? `none:${from}:${receivedAt.toISOString()}`;
  if ((await db.query('SELECT 1 FROM inbound_messages WHERE message_id = $1', [id])).rowCount) return kind;

  // Act first, record second: after a crash in between, the message is simply handled again.
  if (kind === 'BOUNCE') await recordBounce({ contactId, response: bounce!.response });
  if (kind === 'REPLY' || kind === 'OPT_OUT') await recordReply(contactId, receivedAt, refs);
  if (kind === 'OPT_OUT') await db.query('UPDATE contacts SET do_not_contact = TRUE WHERE id = $1', [contactId]);
  await db.query(`INSERT INTO inbound_messages (message_id, contact_id, kind, from_email, subject, received_at)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [id, contactId, kind, from, (m.subject ?? '').slice(0, 300), receivedAt]);
  log.info({ kind }, '[outbound] inbox message matched');
  return kind;
}

let running: Promise<boolean> | null = null;
let retryAfter = 0;

/** Reads new mail once. False when the inbox could not be read. */
export function checkInbox(force = false): Promise<boolean> {
  if (!config().imap.host) return Promise.resolve(false);
  if (!force && Date.now() < retryAfter) return Promise.resolve(false);
  running ??= readNewMail().then(() => { retryAfter = 0; return true; }, async (err: any) => {
    const why = err.authenticationFailed ? 'The mail server refused the IMAP user name or password' : err.responseText || err.message || 'Connection failed';
    // A wrong password retried every few minutes gets accounts locked.
    retryAfter = Date.now() + (err.authenticationFailed ? 60 : 2) * 60_000;
    log.error({ err: why }, '[outbound] inbox check failed');
    await db.query('UPDATE inbox_state SET last_error = $1 WHERE id = 1', [String(why).slice(0, 300)]).catch(() => {});
    return false;
  }).finally(() => { running = null; });
  return running;
}

async function readNewMail(): Promise<void> {
  const { imap } = config();
  const client = new ImapFlow({
    host: imap.host, port: imap.port, secure: imap.secure, auth: { user: imap.user, pass: imap.pass },
    logger: false, connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000
  });
  client.on('error', () => {}); // also rejects the pending command, which is what we handle
  await client.connect();
  try {
    // Read-only: nothing in the mailbox is marked as read, moved or deleted.
    const box = await client.mailboxOpen(imap.mailbox, { readOnly: true });
    const mailbox = `${imap.user}@${imap.host}/${imap.mailbox}`, validity = String(box.uidValidity);
    const { rows: [st] } = await db.query('SELECT * FROM inbox_state WHERE id = 1');
    const known = st.mailbox === mailbox && st.uid_validity === validity;
    const last = known ? Number(st.last_uid) : 0;
    if (!known) await db.query('UPDATE inbox_state SET mailbox = $1, uid_validity = $2, last_uid = 0 WHERE id = 1', [mailbox, validity]);

    const found = box.exists ? await client.search(last ? { uid: `${last + 1}:*` } : { since: new Date(Date.now() - FIRST_LOOK_DAYS * 86400_000) }, { uid: true }) : [];
    const uids = (found || []).filter(u => u > last).sort((a, b) => a - b); // "n:*" always includes the newest message
    const seen = (uid: number) => db.query('UPDATE inbox_state SET last_uid = $1 WHERE id = 1', [uid]);
    for (let i = 0; i < uids.length; i += 200) {
      const batch = uids.slice(i, i + 200);
      const heads = await client.fetchAll(batch, { uid: true, size: true, internalDate: true, envelope: true, headers: ['references', 'content-type'] }, { uid: true });
      for (const h of heads.sort((a, b) => a.uid - b.uid)) {
        const from = h.envelope?.from?.[0]?.address ?? '', headers = h.headers?.toString() ?? '';
        const at = new Date(h.internalDate ?? h.envelope?.date ?? Date.now());
        const refs = `${h.envelope?.inReplyTo ?? ''} ${headers}`.match(/<[^\s<>]+@[^\s<>]+>/g) ?? [];
        const report = /delivery-status/i.test(headers) || /^(mailer-daemon|postmaster)@/i.test(from);
        // Headers decide. Private mail is never downloaded.
        if (report || await findContact(refs, from, at)) {
          const msg = await client.fetchOne(String(h.uid), { source: { maxLength: MAX_BYTES } }, { uid: true });
          if (msg && msg.source) await processMessage(msg.source, at);
        }
        await seen(h.uid);
      }
      await seen(batch.at(-1)!);
    }
    await db.query('UPDATE inbox_state SET checked_at = NOW(), last_error = NULL WHERE id = 1');
  } finally {
    await client.logout().catch(() => client.close());
  }
}

/** Before a follow-up: true when we know the inbox was read in the last few minutes. */
export async function inboxIsFresh(minutes = 3): Promise<boolean> {
  const { rows } = await db.query(`SELECT 1 FROM inbox_state WHERE id = 1 AND last_error IS NULL AND checked_at > NOW() - $1 * INTERVAL '1 minute'`, [minutes]);
  return !!rows[0] || checkInbox();
}

export async function inboxStatus() {
  const { rows: [st] } = await db.query('SELECT checked_at, last_error FROM inbox_state WHERE id = 1');
  return { configured: !!config().imap.host, checkedAt: st?.checked_at ?? null, error: st?.last_error ?? null };
}

export function startInboxWatcher(): void {
  if (!config().imap.host) return;
  void checkInbox();
  cron.schedule('*/5 * * * *', () => { void checkInbox(); });
}
