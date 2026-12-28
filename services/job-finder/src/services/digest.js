/** The daily summary email, sent only to you. Off until DIGEST_EMAIL_TO is set. */
const nodemailer = require('nodemailer');
const db = require('../db');
const logger = require('../utils/logger');
const { todaySummary, today, timezone } = require('./insights');
const { config, sendBlockers } = require('../outbound/config.ts');

const KEY = 'digest_sent_on';
const to = () => (process.env.DIGEST_EMAIL_TO || '').trim();
const hour = () => { const h = Number(process.env.DIGEST_HOUR || 8); return h >= 0 && h <= 23 ? Math.floor(h) : 8; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Plain text, or null when there is nothing worth an email. */
function compose(s) {
  const parts = [], heads = [];
  const block = (title, lines) => parts.push(`${title}\n${lines.map(l => `- ${l}`).join('\n')}`);
  if (s.outbound.breaker) { heads.push('email sending stopped'); parts.push(`Email sending stopped: ${s.outbound.breaker}`); }
  if (s.replies.length) {
    heads.push(plural(s.replies.length, 'reply', 'replies'));
    block('Replies in the last 24 hours', s.replies.map(r => `${r.full_name || r.handle || r.email}, ${r.company}${r.do_not_contact ? ' (asked you not to write again)' : ''}`));
  }
  if (s.followUps.length) {
    heads.push(`${plural(s.followUps.length, 'follow-up')} due`);
    block('Follow-ups due', s.followUps.map(f => `${f.job_title}, ${f.company_name} (due ${f.follow_up_date})\n  ${f.apply_link}`));
  }
  if (s.newMatches.length) {
    heads.push(plural(s.newMatches.length, 'new match', 'new matches'));
    block('New matches', s.newMatches.slice(0, 15).map(j => `${j.match_score}% ${j.job_title}, ${j.company_name}\n  ${j.apply_link}`));
    if (s.newMatches.length > 15) parts.push(`And ${s.newMatches.length - 15} more on the Today page.`);
  }
  if (!heads.length) return null;
  if (s.outbound.linkedinReady) parts.push(`LinkedIn: ${s.outbound.linkedinReady} ready to send by hand.`);
  if (s.outbound.inbox.error) parts.push(`Your inbox could not be checked for replies: ${s.outbound.inbox.error}`);
  return { subject: `Jobs today: ${heads.join(', ')}`.replace(/[\r\n]+/g, ' '), text: parts.join('\n\n') };
}

async function send(summary) {
  const mail = compose(summary);
  if (!mail) return false;
  const c = config();
  const t = nodemailer.createTransport({ host: c.smtp.host, port: c.smtp.port, secure: c.smtp.secure, ...(c.smtp.user && { auth: { user: c.smtp.user, pass: c.smtp.pass } }),
    connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000 });
  try { await t.sendMail({ from: { name: 'Job Aggregator', address: c.fromEmail }, to: to(), ...mail }); }
  finally { t.close(); }
  return true;
}

let failures = 0;

/** Called every 10 minutes: sends once a day, at DIGEST_HOUR or when the computer is next on. */
async function sendIfDue(now = new Date()) {
  if (!to()) return 'off';
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone(), hour: '2-digit', hourCycle: 'h23' }).format(now));
  if (h < hour()) return 'too early';
  if ((await sendBlockers()).length) return 'not set up';
  const day = today(now);
  const { rowCount } = await db.query(`INSERT INTO app_state (key, value) VALUES ($1,$2)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value WHERE app_state.value <> EXCLUDED.value`, [KEY, day]);
  if (!rowCount) return 'already sent';
  try {
    const sent = await send(await todaySummary());
    failures = 0;
    return sent ? 'sent' : 'nothing to report';
  } catch (err) {
    logger.error({ err: err.message }, 'summary email failed');
    if (++failures < 3) await db.query("UPDATE app_state SET value = '' WHERE key = $1", [KEY]); // try again in 10 minutes
    else failures = 0;
    return 'failed';
  }
}

const status = async () => ({ to: to() || null, hour: hour(), blockers: to() ? await sendBlockers() : [] });

module.exports = { compose, sendIfDue, status };
