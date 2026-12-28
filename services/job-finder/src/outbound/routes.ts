import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { timingSafeEqual } from 'node:crypto';
import db from './db.ts';
import { config, sender } from './config.ts';
import { cleanEmail, companyDomain, founderSearchUrl, isTimezone, REGIONS } from './lib/domain.ts';
import { importRows, linkedinUrl, parseCsv, saveLead, SOURCES } from './services/importer.ts';
import { discovery, startDiscovery } from './services/discoveryService.ts';
import { enrichCompany, kickWorker, verifyContactMx, worker } from './services/autoEnricher.ts';
import { bumpPitch, generateForContact } from './services/aiPitchGenerator.ts';
import { auditLine, auditReport } from './services/siteAudit.ts';
import { dailyQueue, linkedinOpenUrl, markSent, snooze } from './services/linkedinQueue.ts';
import { TRACKS } from './seed/learningPlan.ts';
import { checkInbox, inboxStatus } from './jobs/inboxWatcher.ts';
import { compose, markEmailSent, pause, recordBounce, recordReply, resume, schedulerStatus, sendEmailAgain, sentToday } from './jobs/emailScheduler.ts';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

class HttpError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }
const h = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).then(out => { if (!res.headersSent) res.json(out ?? { ok: true }); }).catch(next);
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const id = (req: Request) => {
  const v = String(req.params.id);
  if (!UUID.test(v)) throw new HttpError(400, 'Invalid id');
  return v;
};
const ids = (v: unknown): string[] => {
  if (!Array.isArray(v) || !v.length || v.length > 500 || !v.every(x => UUID.test(x))) throw new HttpError(400, 'ids must be a list of 1-500 ids');
  return v;
};

// ── Import and discovery ──
const importHandler = h(async req => {
  const source = req.body?.source || 'Apollo_CSV';
  if (!SOURCES.includes(source)) throw new HttpError(400, `source must be one of ${SOURCES.join(', ')}`);
  const rows = req.file ? parseCsv(req.file.buffer.toString('utf8')) : req.body?.csv ? parseCsv(String(req.body.csv)) : req.body?.rows;
  if (!Array.isArray(rows) || !rows.length) throw new HttpError(400, 'No rows found. Send a CSV file with a header row, or JSON { rows: [...] }.');
  if (rows.length > 5000) throw new HttpError(400, 'Import at most 5,000 rows at a time');
  const result = await importRows(rows, source);
  kickWorker();
  return result;
});
router.post(['/api/companies/import-csv', '/api/companies/import'], upload.single('file'), importHandler);

router.post(['/api/discovery/sync', '/api/discovery/international'], h(async (req, res) => {
  const s = req.body?.sources;
  if (!startDiscovery(Array.isArray(s) && s.length ? s : undefined)) throw new HttpError(409, 'Discovery is already running');
  res.status(202).json({ started: true });
}));
router.get('/api/discovery/status', h(async () => ({ discovery, worker })));

router.post('/api/ai/enrich-batch', h(async req => {
  const list = req.body?.contactIds ? ids(req.body.contactIds)
    : (await db.query(`SELECT id FROM contacts WHERE ai_email_body IS NULL ORDER BY created_at LIMIT 25`)).rows.map(r => r.id as string);
  if (list.length > 25) throw new HttpError(400, 'At most 25 contacts per batch');
  const out: Record<string, number> = {};
  const queue = [...list];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) { const s = await generateForContact(c) ?? 'missing'; out[s] = (out[s] ?? 0) + 1; }
  }));
  return { processed: list.length, bySource: out };
}));

// ── Companies and contacts ──
const STATUSES = ['NEW', 'AUDITED', 'QUEUED', 'OUTREACH_ACTIVE', 'REPLIED', 'INTERVIEW', 'ARCHIVED'];
const STAGES = ['NEW', 'EMAIL_QUEUED', 'EMAIL_SENT', 'LI_CONNECT_SENT', 'FOLLOWUP_DUE', 'REPLIED'];

router.get('/api/outbound/companies', h(async req => {
  const q = req.query as Record<string, string>;
  const where: string[] = [], args: unknown[] = [];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replaceAll('?', `$${args.length}`)); };
  if (q.search) add(`(co.name ILIKE ? OR co.domain ILIKE ? OR co.industry_niche ILIKE ? OR EXISTS (SELECT 1 FROM contacts x WHERE x.company_id = co.id AND (x.full_name ILIKE ? OR x.email ILIKE ?)))`, `%${q.search.replace(/[\\%_]/g, '\\$&')}%`);
  if (q.status) add('co.status = ?', q.status); else where.push(`co.status <> 'ARCHIVED'`);
  if (q.signal) add('co.buying_signal = ?', q.signal);
  if (q.dmarc) add('co.dmarc_policy = ?', q.dmarc);
  if (q.stage) add('EXISTS (SELECT 1 FROM contacts x WHERE x.company_id = co.id AND x.outreach_stage = ?)', q.stage);
  if (q.region === 'unknown') where.push('co.country IS NULL');
  else if (q.region === 'intl') add('co.country = ANY(?)', Object.entries(REGIONS).filter(([k]) => k !== 'IN').flatMap(([, v]) => v));
  else if (REGIONS[q.region ?? '']) add('co.country = ANY(?)', REGIONS[q.region!]);
  if (q.has === 'email') where.push('EXISTS (SELECT 1 FROM contacts x WHERE x.company_id = co.id AND x.email IS NOT NULL)');
  if (q.has === 'unsent') where.push(`EXISTS (SELECT 1 FROM contacts x WHERE x.company_id = co.id AND x.email IS NOT NULL AND NOT x.do_not_contact
    AND NOT EXISTS (SELECT 1 FROM outreach_logs l WHERE l.contact_id = x.id AND l.channel = 'EMAIL'))`);
  if (q.size === 'fit') where.push('co.headcount_fit');
  if (q.size === 'fit_or_unknown') where.push('co.headcount_fit IS NOT FALSE');
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 50)), page = Math.max(1, Number(q.page) || 1);
  const cond = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [total, list] = await Promise.all([
    db.query(`SELECT count(*)::int AS n FROM companies co ${cond}`, args),
    // The contact worth writing to comes first: an address beats a name, a name beats a profile link.
    db.query(`SELECT co.*, COALESCE((SELECT json_agg(c ORDER BY (c.email IS NULL), (c.full_name IS NULL), (c.linkedin_url IS NULL), c.created_at)
        FROM contacts c WHERE c.company_id = co.id), '[]') AS contacts
      FROM companies co ${cond} ORDER BY co.created_at DESC, co.id LIMIT ${limit} OFFSET ${(page - 1) * limit}`, args)
  ]);
  const people = list.rows.flatMap(co => co.contacts as any[]);
  const [{ rows: logs }, sign] = await Promise.all([
    db.query(`SELECT contact_id, channel, action_type, manual, delivery_status, executed_at FROM outreach_logs
      WHERE contact_id = ANY($1::uuid[]) AND delivery_status IN ('SENDING','SENT','BOUNCED','REPLIED') ORDER BY executed_at`, [people.map(c => c.id)]),
    signature()
  ]);
  for (const co of list.rows) {
    Object.assign(co, { audit_line: co.audited_at ? auditLine(co) : null, audit_report: co.audited_at ? auditReport(co) : null, founder_search_url: founderSearchUrl(co.name) });
    for (const c of co.contacts) Object.assign(c, {
      sent: logs.filter(l => l.contact_id === c.id).map(l => ({ channel: l.channel, step: l.action_type, manual: l.manual, at: l.executed_at })),
      open_url: linkedinOpenUrl({ ...c, company: co.name }), exact_profile: !!c.linkedin_url,
      gmail_body: c.ai_email_body ? `${c.ai_email_body}${sign}` : null
    });
  }
  return { total: total.rows[0].n, page, limit, items: list.rows };
}));

router.post('/api/outbound/companies', h(async req => {
  const domain = companyDomain(req.body?.domain);
  if (!domain) throw new HttpError(400, 'Enter a company website or domain');
  const r = await saveLead({ company: String(req.body.name || domain).trim(), domain, source: 'Manual' });
  kickWorker();
  return r;
}));

router.patch('/api/outbound/companies/:id', h(async req => {
  if (!STATUSES.includes(req.body?.status)) throw new HttpError(400, `status must be one of ${STATUSES.join(', ')}`);
  const { rowCount } = await db.query('UPDATE companies SET status = $2 WHERE id = $1', [id(req), req.body.status]);
  if (!rowCount) throw new HttpError(404, 'Company not found');
}));
router.post('/api/outbound/companies/:id/audit', h(async req => {
  await enrichCompany(id(req), { pitches: false });
}));
router.post('/api/outbound/companies/:id/find-contacts', h(async req => {
  await enrichCompany(id(req), { contacts: true });
}));

router.post('/api/outbound/companies/:id/contacts', h(async req => {
  const b = req.body ?? {};
  const email = cleanEmail(b.email);
  if (b.email && !email) throw new HttpError(400, 'That email address is not valid');
  if (!String(b.full_name ?? '').trim()) throw new HttpError(400, 'Enter a name');
  const { rows } = await db.query(`INSERT INTO contacts (company_id, full_name, role_title, email, email_source, linkedin_url)
    SELECT id, $2, $3, $4, CASE WHEN $4::text IS NULL THEN NULL ELSE 'manual' END, $5 FROM companies WHERE id = $1 ON CONFLICT DO NOTHING RETURNING id`,
    [id(req), String(b.full_name).trim(), b.role_title || null, email, linkedinUrl(b.linkedin_url)]);
  if (!rows[0]) throw new HttpError(409, 'That email address is already in your list');
  await enrichCompany(id(req));
  return rows[0];
}));

router.patch('/api/outbound/contacts/:id', h(async req => {
  const cid = id(req), b = req.body ?? {};
  const set: string[] = [], args: unknown[] = [cid];
  const put = (col: string, v: unknown) => { args.push(v); set.push(`${col} = $${args.length}`); };
  for (const k of ['full_name', 'role_title']) if (k in b) put(k, String(b[k] ?? '').trim() || null);
  if ('linkedin_url' in b) {
    const u = linkedinUrl(b.linkedin_url);
    if (b.linkedin_url && !u) throw new HttpError(400, 'Use a linkedin.com profile link');
    put('linkedin_url', u);
  }
  if ('timezone' in b) {
    if (b.timezone && !isTimezone(b.timezone)) throw new HttpError(400, 'Use a timezone such as Europe/London');
    put('timezone', b.timezone || null);
  }
  let email: string | null = null;
  if ('email' in b) {
    email = cleanEmail(b.email);
    if (b.email && !email) throw new HttpError(400, 'That email address is not valid');
    put('email', email); put('email_source', email && 'manual'); put('email_verified', false);
  }
  const pitch = ['ai_email_subject', 'ai_email_body', 'ai_linkedin_note', 'ai_followup_dm'].filter(k => k in b);
  for (const k of pitch) {
    const v = String(b[k] ?? '').trim();
    if (!v) throw new HttpError(400, 'Message text cannot be empty');
    if (k === 'ai_linkedin_note' && v.length > 280) throw new HttpError(400, 'The LinkedIn note is over 280 characters');
    if (k === 'ai_email_subject' && /[\r\n]/.test(v)) throw new HttpError(400, 'The subject must be one line');
    put(k, v);
  }
  if (pitch.length) put('pitch_source', 'edited');
  if ('do_not_contact' in b) { put('do_not_contact', !!b.do_not_contact); if (b.do_not_contact) { put('email_queued_at', null); put('li_dm_due_at', null); } }
  if (!set.length) throw new HttpError(400, 'Nothing to update');
  try {
    const { rowCount } = await db.query(`UPDATE contacts SET ${set.join(', ')} WHERE id = $1`, args);
    if (!rowCount) throw new HttpError(404, 'Contact not found');
  } catch (err: any) {
    if (err.code === '23505') throw new HttpError(409, 'That email address is already in your list');
    throw err;
  }
  if (email) await verifyContactMx(cid, email);
  return (await db.query('SELECT * FROM contacts WHERE id = $1', [cid])).rows[0];
}));

router.post('/api/outbound/contacts/:id/regenerate', h(async req => {
  const source = await generateForContact(id(req));
  if (!source) throw new HttpError(404, 'Contact not found');
  return { source };
}));
router.get('/api/outbound/contacts/:id/preview', h(async req => {
  const { rows: [c] } = await db.query('SELECT c.*, co.name AS company FROM contacts c JOIN companies co ON co.id = c.company_id WHERE c.id = $1', [id(req)]);
  if (!c?.ai_email_body) throw new HttpError(404, 'No email drafted yet');
  return { INITIAL: await compose({ ...c, step: 'INITIAL' }), FOLLOWUP_DAY3: await compose({ ...c, step: 'FOLLOWUP_DAY3' }), FOLLOWUP_DAY7: await compose({ ...c, step: 'FOLLOWUP_DAY7' }) };
}));

/** Only contacts that pass every send rule are queued; the rest are reported. */
router.post('/api/outbound/contacts/queue', h(async req => {
  const list = ids(req.body?.ids);
  const { rows } = await db.query(`
    UPDATE contacts c SET email_queued_at = NOW(), outreach_stage = CASE WHEN outreach_stage = 'NEW' THEN 'EMAIL_QUEUED' ELSE outreach_stage END
    FROM companies co WHERE co.id = c.company_id AND c.id = ANY($1::uuid[]) AND c.email_queued_at IS NULL
      AND c.email IS NOT NULL AND c.email_verified AND c.email_source <> 'guessed' AND c.ai_email_body IS NOT NULL AND NOT c.do_not_contact
      AND c.outreach_stage <> 'REPLIED' AND co.status NOT IN ('REPLIED','INTERVIEW','ARCHIVED')
      AND NOT EXISTS (SELECT 1 FROM outreach_logs l WHERE l.contact_id = c.id AND l.channel = 'EMAIL' AND l.delivery_status IN ('SENDING','SENT','BOUNCED','REPLIED'))
    RETURNING c.id, c.company_id`, [list]);
  await db.query(`UPDATE companies SET status = 'QUEUED' WHERE id = ANY($1::uuid[]) AND status IN ('NEW','AUDITED')`, [rows.map(r => r.company_id)]);
  return { queued: rows.length, skipped: list.length - rows.length };
}));
router.post('/api/outbound/contacts/unqueue', h(async req => {
  const { rowCount } = await db.query(`UPDATE contacts SET email_queued_at = NULL, outreach_stage = CASE WHEN outreach_stage = 'EMAIL_QUEUED' THEN 'NEW' ELSE outreach_stage END
    WHERE id = ANY($1::uuid[])`, [ids(req.body?.ids)]);
  return { unqueued: rowCount };
}));
router.post('/api/outbound/contacts/:id/replied', h(async req => { await recordReply(id(req)); }));
router.post('/api/outbound/contacts/:id/bounced', h(async req => {
  if (!await recordBounce({ contactId: id(req), response: 'Marked as bounced by hand' })) throw new HttpError(409, 'No sent email to mark as bounced');
}));

// ── Email sent by hand from your own mailbox ──
/** The sign-off under a hand-sent email. The scheduler's own footer is in compose(). */
async function signature(): Promise<string> {
  const me = await sender();
  return `\n\nBest,\n${[me.name, me.linkedin].filter(Boolean).join('\n')}`;
}

router.post('/api/outbound/contacts/:id/manual-sent', h(async req => {
  const step = req.body?.step === 'BUMP' ? 'FOLLOWUP_DAY3' : 'INITIAL';
  const cid = id(req);
  if (step === 'FOLLOWUP_DAY3' && !(await db.query(`SELECT 1 FROM outreach_logs WHERE contact_id = $1 AND channel = 'EMAIL' AND action_type = 'INITIAL' AND delivery_status IN ('SENT','REPLIED')`, [cid])).rowCount)
    throw new HttpError(409, 'Mark the first email as sent before the follow-up');
  const { rowCount } = await db.query(`INSERT INTO outreach_logs (contact_id, channel, action_type, delivery_status, manual, smtp_response)
    SELECT id, 'EMAIL', $2, 'SENT', TRUE, 'Sent by hand' FROM contacts WHERE id = $1 AND email IS NOT NULL ON CONFLICT DO NOTHING`, [cid, step]);
  if (!rowCount) throw new HttpError(409, 'Already marked as sent');
  await db.query(`UPDATE contacts SET email_queued_at = NULL, outreach_stage = CASE WHEN outreach_stage = 'REPLIED' THEN outreach_stage ELSE 'EMAIL_SENT' END WHERE id = $1`, [cid]);
  await db.query(`UPDATE companies SET status = 'OUTREACH_ACTIVE' WHERE status IN ('NEW','AUDITED','QUEUED') AND id = (SELECT company_id FROM contacts WHERE id = $1)`, [cid]);
  return { sentToday: await sentToday() };
}));
/** A mis-tap: takes back the hand-sent mark made in the last 10 minutes. */
router.delete('/api/outbound/contacts/:id/manual-sent', h(async req => {
  const { rows } = await db.query(`DELETE FROM outreach_logs WHERE id = (SELECT id FROM outreach_logs WHERE contact_id = $1 AND channel = 'EMAIL' AND manual
    AND executed_at > NOW() - INTERVAL '10 minutes' ORDER BY executed_at DESC LIMIT 1) RETURNING action_type`, [id(req)]);
  if (!rows[0]) throw new HttpError(409, 'Nothing to undo');
  if (rows[0].action_type === 'INITIAL') await db.query(`UPDATE contacts SET outreach_stage = 'NEW' WHERE id = $1 AND outreach_stage = 'EMAIL_SENT'`, [id(req)]);
}));

/** First emails sent by hand three or more days ago, with no answer and no follow-up yet. */
async function nudges(limit: number) {
  const sign = await signature();
  const { rows } = await db.query(`
    SELECT c.id, c.full_name, c.handle, c.email, c.ai_email_subject, co.name AS company, co.domain, l.executed_at AS sent_at, count(*) OVER ()::int AS total
    FROM outreach_logs l JOIN contacts c ON c.id = l.contact_id JOIN companies co ON co.id = c.company_id
    WHERE l.channel = 'EMAIL' AND l.action_type = 'INITIAL' AND l.manual AND l.delivery_status = 'SENT' AND l.executed_at <= NOW() - INTERVAL '3 days'
      AND c.email IS NOT NULL AND NOT c.do_not_contact AND c.outreach_stage <> 'REPLIED' AND co.status NOT IN ('REPLIED','INTERVIEW','ARCHIVED')
      AND NOT EXISTS (SELECT 1 FROM outreach_logs f WHERE f.contact_id = c.id AND f.channel = 'EMAIL' AND f.action_type = 'FOLLOWUP_DAY3')
    ORDER BY l.executed_at, c.id LIMIT $1`, [limit]);
  return { total: rows[0]?.total ?? 0, items: rows.map(({ total: _t, ...r }) => { const b = bumpPitch(r); return { ...r, subject: b.subject, body: `${b.body}${sign}` }; }) };
}

// ── Pitch settings ──
router.get('/api/outbound/settings', h(async () => (await db.query('SELECT offer_trial FROM outbound_state WHERE id = 1')).rows[0]));
/** Changing the offer redrafts template pitches that were neither edited nor sent. */
router.put('/api/outbound/settings', h(async req => {
  if (typeof req.body?.offer_trial !== 'boolean') throw new HttpError(400, 'offer_trial must be true or false');
  await db.query('UPDATE outbound_state SET offer_trial = $1 WHERE id = 1', [req.body.offer_trial]);
  const { rows } = await db.query<{ id: string }>(`SELECT c.id FROM contacts c WHERE c.pitch_source = 'template' AND c.email_queued_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM outreach_logs l WHERE l.contact_id = c.id) LIMIT 500`);
  for (const r of rows) await generateForContact(r.id);
  return { offer_trial: req.body.offer_trial, redrafted: rows.length };
}));

// ── LinkedIn: a person clicks every send ──
router.get('/api/linkedin/daily-queue', h(() => dailyQueue()));
router.post('/api/linkedin/:id/sent', h(async req => {
  const ch = req.body?.channel;
  if (ch !== 'LINKEDIN_CONNECT' && ch !== 'LINKEDIN_DM') throw new HttpError(400, 'channel must be LINKEDIN_CONNECT or LINKEDIN_DM');
  if (!await markSent(id(req), ch)) throw new HttpError(409, 'Already marked as sent');
}));
router.post('/api/linkedin/:id/snooze', h(async req => { await snooze(id(req)); }));

// ── Scheduler ──
router.get('/api/outbound/scheduler', h(() => schedulerStatus()));
router.post('/api/outbound/scheduler/pause', h(async () => { await pause('Paused by you.'); }));
router.post('/api/outbound/scheduler/resume', h(async () => {
  const blockers = await resume();
  if (blockers.length) throw new HttpError(409, blockers.join('. '));
}));
router.post('/api/outbound/inbox/check', h(async () => {
  if (!(await inboxStatus()).configured) throw new HttpError(409, 'Set IMAP_HOST, IMAP_USER and IMAP_PASS in .env first');
  if (!await checkInbox(true)) throw new HttpError(502, (await inboxStatus()).error ?? 'The inbox could not be read');
}));
router.get('/api/outbound/inbox', h(async () => (await db.query(`SELECT m.kind, m.subject, m.from_email, m.received_at, c.full_name, c.handle, c.email, co.name AS company
    FROM inbound_messages m JOIN contacts c ON c.id = m.contact_id JOIN companies co ON co.id = c.company_id ORDER BY m.received_at DESC LIMIT 50`)).rows));
router.get('/api/outbound/logs', h(async req => {
  const limit = Math.min(500, Number(req.query.limit) || 100);
  return (await db.query(`SELECT l.*, c.full_name, c.handle, c.email, co.name AS company, co.domain FROM outreach_logs l
    JOIN contacts c ON c.id = l.contact_id JOIN companies co ON co.id = c.company_id ORDER BY l.executed_at DESC LIMIT $1`, [limit])).rows;
}));

const SETTLED = 'This email is no longer unconfirmed';
router.post('/api/outbound/logs/:id/mark-sent', h(async req => {
  if (!await markEmailSent(id(req))) throw new HttpError(409, SETTLED);
}));
router.post('/api/outbound/logs/:id/send-again', h(async req => {
  const r = await sendEmailAgain(id(req));
  if (r === 'gone') throw new HttpError(409, SETTLED);
  if (r === 'not allowed') throw new HttpError(409, 'Not sent again: this contact has replied, is blocked, or has no confirmed address. Use "Mark as Sent" to clear it.');
}));

/** KumoMTA log records (https://docs.kumomta.com/reference/log_record/), one or an array. */
router.post('/api/outbound/webhooks/kumomta', h(async req => {
  const secret = Buffer.from(config().webhookSecret), given = Buffer.from(String(req.get('x-webhook-secret') ?? ''));
  if (!secret.length || secret.length !== given.length || !timingSafeEqual(secret, given)) throw new HttpError(401, 'Bad webhook secret');
  let matched = 0;
  for (const r of Array.isArray(req.body) ? req.body : [req.body]) {
    const text = [r?.response?.code, r?.response?.content].filter(Boolean).join(' ') || r?.type;
    const to = Array.isArray(r?.recipient) ? r.recipient[0] : r?.recipient;
    const hdr = r?.headers?.['Message-ID'] ?? r?.headers?.['Message-Id'];
    if (['Bounce', 'OOB', 'Expiration', 'AdminBounce'].includes(r?.type)) {
      if (await recordBounce({ messageId: hdr, email: to, response: text })) matched++;
    } else if (r?.type === 'Feedback') {
      const addr = cleanEmail(String(r.feedback_report?.original_rcpto_to?.[0] ?? to ?? '').replace(/[<>]/g, ''));
      const u = await db.query('UPDATE contacts SET do_not_contact = TRUE, email_queued_at = NULL WHERE lower(email) = $1', [addr]);
      matched += u.rowCount ?? 0;
    }
  }
  return { matched };
}));

// ── Overview and learning ──
router.get('/api/outbound/overview', h(async () => {
  const [sched, li, { rows: [k] }, { rows: days }] = await Promise.all([
    schedulerStatus(), dailyQueue(),
    db.query(`SELECT
      (SELECT count(*)::int FROM companies) AS companies,
      (SELECT count(*)::int FROM companies WHERE audited_at IS NOT NULL) AS audited,
      (SELECT count(*)::int FROM companies WHERE dmarc_policy IN ('missing','none')) AS dmarc_flaws,
      (SELECT count(*)::int FROM contacts WHERE ai_email_body IS NOT NULL) AS pitched,
      (SELECT count(*)::int FROM contacts WHERE email_queued_at IS NOT NULL) AS queued,
      (SELECT count(*)::int FROM contacts WHERE outreach_stage = 'REPLIED') AS replies,
      (SELECT count(*)::int FROM companies WHERE status = 'INTERVIEW') AS interviews,
      (SELECT count(*)::int FROM outreach_logs WHERE delivery_status IN ('SENT','REPLIED')) AS touches,
      (SELECT count(*)::int FROM daily_learning_plan WHERE completed AND track = ANY($2)) AS learned,
      (NOW() AT TIME ZONE $1)::date::text AS today`, [config().defaultTimezone, TRACKS]),
    db.query(`SELECT DISTINCT (completed_at AT TIME ZONE $1)::date::text AS d FROM daily_learning_plan WHERE completed_at IS NOT NULL ORDER BY d DESC`, [config().defaultTimezone])
  ]);
  return { ...k, streak: streak(days.map(r => r.d), k.today), scheduler: sched,
    linkedin: { done: li.connects.done + li.dms.done, ready: li.connects.items.length + li.dms.items.length, limit: li.limit * 2 } };
}));

/** Consecutive study days ending today, or yesterday if today isn't done yet. */
export function streak(days: string[], today: string): number {
  const set = new Set(days);
  const back = (d: string) => new Date(Date.parse(d) - 86400_000).toISOString().slice(0, 10);
  let d = set.has(today) ? today : back(today), n = 0;
  while (set.has(d)) { n++; d = back(d); }
  return n;
}

/** The three active tracks, plus any older lesson that still holds your notes or a completion. */
async function lessons() {
  const { rows } = await db.query(`SELECT * FROM daily_learning_plan WHERE track = ANY($1) OR completed OR user_notes <> ''
    ORDER BY day_number, array_position($1, track) NULLS LAST`, [TRACKS]);
  const open = rows.find(r => !r.completed && (TRACKS as readonly string[]).includes(r.track));
  return { currentDay: (open?.day_number ?? 30) as number, tracks: TRACKS, items: rows };
}
router.get('/api/learning', h(() => lessons()));
router.patch('/api/learning/:lid', h(async req => {
  const lid = Number(req.params.lid);
  if (!Number.isInteger(lid)) throw new HttpError(400, 'Invalid id');
  const b = req.body ?? {};
  const secs = Number.isFinite(b.seconds_spent) ? Math.max(0, Math.min(4 * 3600, Math.round(b.seconds_spent))) : null;
  const { rows } = await db.query(`UPDATE daily_learning_plan SET
      user_notes = COALESCE($2, user_notes), completed = COALESCE($3, completed), seconds_spent = COALESCE($4, seconds_spent),
      completed_at = CASE WHEN $3 IS NULL THEN completed_at WHEN $3 THEN COALESCE(completed_at, NOW()) ELSE NULL END
    WHERE id = $1 RETURNING *`, [lid, typeof b.user_notes === 'string' ? b.user_notes : null, typeof b.completed === 'boolean' ? b.completed : null, secs]);
  if (!rows[0]) throw new HttpError(404, 'Lesson not found');
  return rows[0];
}));

// ── Today: one screen for the whole day ──
router.get('/api/outbound/today', h(async () => {
  const tz = config().defaultTimezone, c = config();
  const [plan, sched, li, due, { rows: [k] }, { rows: days }, { rows: replies }] = await Promise.all([
    lessons(), schedulerStatus(), dailyQueue(), nudges(5),
    db.query(`SELECT (NOW() AT TIME ZONE $1)::date::text AS today,
      (SELECT count(*)::int FROM applications WHERE status NOT IN ('new','saved','selected','pending','skipped','ignored','failed')
         AND (applied_at AT TIME ZONE $1)::date = (NOW() AT TIME ZONE $1)::date) AS applied,
      (SELECT count(*)::int FROM contacts x JOIN companies co ON co.id = x.company_id WHERE x.email IS NOT NULL AND x.ai_email_body IS NOT NULL
         AND NOT x.do_not_contact AND co.status NOT IN ('REPLIED','INTERVIEW','ARCHIVED')
         AND NOT EXISTS (SELECT 1 FROM outreach_logs l WHERE l.contact_id = x.id AND l.channel = 'EMAIL')) AS ready_emails`, [tz]),
    db.query(`SELECT DISTINCT (completed_at AT TIME ZONE $1)::date::text AS d FROM daily_learning_plan WHERE completed_at IS NOT NULL ORDER BY d DESC`, [tz]),
    db.query(`SELECT c.id, c.full_name, c.handle, c.email, c.replied_at, co.name AS company FROM contacts c JOIN companies co ON co.id = c.company_id
      WHERE c.replied_at > NOW() - INTERVAL '48 hours' ORDER BY c.replied_at DESC LIMIT 10`)
  ]);
  return {
    date: k.today, day: plan.currentDay, streak: streak(days.map(r => r.d), k.today),
    learning: plan.items.filter(l => l.day_number === plan.currentDay && (TRACKS as readonly string[]).includes(l.track))
      .map(l => ({ id: l.id, track: l.track, topic_title: l.topic_title, completed: l.completed, seconds_spent: l.seconds_spent })),
    emails: { done: sched.sentToday, target: c.emailTarget, cap: sched.dailyCap, ready: k.ready_emails },
    linkedin: { done: li.connects.done, target: li.limit, ready: li.connects.items.length, followUps: li.dms.items.length },
    jobs: { done: k.applied, target: c.jobTarget },
    nudges: due.items, nudgesTotal: due.total, replies,
    alerts: { breaker: sched.breaker_open ? sched.pause_reason : null, unconfirmed: sched.unconfirmed.length }
  };
}));

router.use('/api', (err: any, _req: Request, res: Response, next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : err instanceof multer.MulterError ? 400 : 0;
  if (!status) return next(err);
  res.status(status).json({ error: err.message });
});

export default router;
