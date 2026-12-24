/** Weekly numbers for the charts, and the "today" summary shown on the page and emailed. */
const db = require('../db');
const { toInt } = require('../utils/params');

const REPLIED = ['recruiter-replied', 'hr-screening', 'interview', 'technical-interview', 'manager-interview', 'final-interview', 'offer'];
const INTERVIEWS = ['hr-screening', 'interview', 'technical-interview', 'manager-interview', 'final-interview'];
// Back at one of these, an earlier reply or interview was a mis-click.
const BEFORE_REPLY = ['new', 'saved', 'selected', 'pending', 'applying', 'auto-filled', 'applied', 'submitted', 'recruiter-viewed', 'failed', 'skipped', 'ignored'];
const DONE = ['offer', 'rejected', 'withdrawn', 'skipped', 'ignored'];

const timezone = () => process.env.CRON_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone(), dateStyle: 'short' }).format(now);

async function weekly(weeksIn) {
  const weeks = toInt(weeksIn, 12, 4, 52);
  const { rows } = await db.query(`
    WITH firsts AS (
      SELECT e.application_id, min(e.at) FILTER (WHERE e.status = ANY($3)) AS replied, min(e.at) FILTER (WHERE e.status = ANY($4)) AS interview
      FROM application_events e JOIN applications a ON a.id = e.application_id
      WHERE NOT a.status = ANY($5) GROUP BY 1
    ), happened(kind, at) AS (
      SELECT 'applied', applied_at FROM applications WHERE applied_at IS NOT NULL
      UNION ALL SELECT 'replies', replied FROM firsts
      UNION ALL SELECT 'interviews', interview FROM firsts
      UNION ALL SELECT 'emails', executed_at FROM outreach_logs WHERE channel = 'EMAIL' AND delivery_status IN ('SENT','BOUNCED','REPLIED')
      UNION ALL SELECT 'emailReplies', replied_at FROM contacts
        WHERE EXISTS (SELECT 1 FROM outreach_logs l WHERE l.contact_id = contacts.id AND l.channel = 'EMAIL')
    ), w AS (
      SELECT date_trunc('week', NOW() AT TIME ZONE $1) - i * INTERVAL '1 week' AS start FROM generate_series($2::int - 1, 0, -1) i
    )
    SELECT w.start::date AS week, count(*) FILTER (WHERE kind = 'applied')::int AS applied, count(*) FILTER (WHERE kind = 'replies')::int AS replies,
      count(*) FILTER (WHERE kind = 'interviews')::int AS interviews, count(*) FILTER (WHERE kind = 'emails')::int AS emails, count(*) FILTER (WHERE kind = 'emailReplies')::int AS "emailReplies"
    FROM w LEFT JOIN happened h ON date_trunc('week', h.at AT TIME ZONE $1) = w.start GROUP BY w.start ORDER BY w.start`,
  [timezone(), weeks, REPLIED, INTERVIEWS, BEFORE_REPLY]);
  const { rows: [since] } = await db.query('SELECT min(at) AS at FROM application_events');
  return { weeks: rows, historySince: since.at };
}

async function todaySummary() {
  const { buildScoredJobs } = require('../routes/jobs'); // here, because that file loads the sources
  const { schedulerStatus } = require('../outbound/jobs/emailScheduler.ts');
  const { dailyQueue } = require('../outbound/services/linkedinQueue.ts');
  const date = today();
  const [{ scored }, followUps, replies, sched, li] = await Promise.all([
    buildScoredJobs({ hours: 48, excludeClosed: true, requireApplyLink: true }),
    db.query(`SELECT a.job_id, a.status, a.follow_up_date, a.notes, j.job_title, j.company_name, j.apply_link FROM applications a JOIN jobs j ON j.id = a.job_id
      WHERE a.follow_up_date <= $1::date AND NOT a.status = ANY($2) ORDER BY a.follow_up_date LIMIT 50`, [date, DONE]),
    db.query(`SELECT c.full_name, c.handle, c.email, c.do_not_contact, c.replied_at, co.name AS company FROM contacts c JOIN companies co ON co.id = c.company_id
      WHERE c.replied_at > NOW() - INTERVAL '24 hours' ORDER BY c.replied_at DESC`),
    schedulerStatus(), dailyQueue()
  ]);
  const since = Date.now() - 24 * 3600_000;
  const pick = j => ({ id: j.id, job_title: j.job_title, company_name: j.company_name, location: j.location, match_score: j.match_score, match_profile: j.match_profile, apply_link: j.apply_link, source: j.source });
  return {
    date, newMatches: scored.filter(j => new Date(j.created_at).getTime() > since).map(pick),
    followUps: followUps.rows, replies: replies.rows,
    outbound: { paused: sched.paused, sentToday: sched.sentToday, inbox: sched.inbox, breaker: sched.breaker_open ? sched.pause_reason : null,
      linkedinReady: li.connects.items.length + li.dms.items.length }
  };
}

module.exports = { weekly, todaySummary, today, timezone };
