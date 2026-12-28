const { Pool, types } = require('pg');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

// Keep DATE columns as 'YYYY-MM-DD'. The default turns them into local-midnight
// Dates, which JSON then shifts to the previous day east of Greenwich.
types.setTypeParser(types.builtins.DATE, v => v);

let pool = null;
let initialized = false;

async function init() {
  if (initialized) return;

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Add it to .env (see .env.example).');
  }

  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000
  });

  pool.on('error', (err) => logger.error({ err }, 'pg pool error'));

  if (!fs.existsSync(SCHEMA_PATH)) {
    throw new Error(`Schema file not found: ${SCHEMA_PATH}`);
  }
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  await pool.query(schema);

  // Phase 6 opt-in migration is sticky.
  //
  // schema.sql recreates the NARROW applications_status_check on every startup.
  // If the user has opted into the extended pipeline, that would drop the wider
  // constraint — and then fail outright once any row holds 'selected' etc.
  // Presence of the follow_up_date column is the opt-in marker, so re-apply the
  // migration here to restore the wider constraint after schema.sql has run.
  // No-op for anyone who hasn't opted in.
  try {
    if (await hasExtendedApplicationTracking()) {
      await pool.query(fs.readFileSync(APP_TRACKING_MIGRATION, 'utf-8'));
      logger.info('extended application tracking re-applied after schema run');
    }
  } catch (err) {
    logger.error({ err: err.message }, 'could not re-apply extended application tracking');
  }

  initialized = true;
  logger.info('database schema ready');
}

const APP_TRACKING_MIGRATION = path.join(__dirname, 'migrations', '002_application_tracking.sql');

// Has the opt-in Phase 6 migration been applied? Cached after the first probe;
// the migration runner resets it.
let extendedTrackingCache = null;
async function hasExtendedApplicationTracking() {
  if (extendedTrackingCache !== null) return extendedTrackingCache;
  const res = await pool.query(`
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'applications' AND column_name = 'follow_up_date'
     LIMIT 1
  `);
  extendedTrackingCache = res.rowCount > 0;
  return extendedTrackingCache;
}
function resetApplicationCapabilityCache() { extendedTrackingCache = null; }

/** For scripts that must not create or change any table. */
function connectOnly() { pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 2 }); }

/** A dedicated client for a transaction. The caller must release() it. */
function connect() { return pool.connect(); }

async function query(text, params) {
  return pool.query(text, params);
}

// ─── Jobs ───

/**
 * Normalize a posted_date value from any source into something Postgres TIMESTAMPTZ
 * will accept: ISO string, Date, or null. Rejects NaN / out-of-range values.
 *
 * Accepts: unix seconds (int ~1e9), unix ms (int ~1e12), ISO strings, Date, numeric strings.
 * Returns: ISO string or null.
 */
function coercePostedDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString();

  // Numeric strings → number
  let n = v;
  if (typeof n === 'string' && /^\d+$/.test(n.trim())) n = Number(n);

  if (typeof n === 'number' && Number.isFinite(n)) {
    // Heuristic: >1e12 = ms, >1e9 = seconds, else bogus (year-like).
    const ms = n > 1e12 ? n : n > 1e9 ? n * 1000 : null;
    if (ms === null) return null;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  if (typeof v === 'string') {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  return null;
}

async function upsertJobs(jobs) {
  if (!jobs || jobs.length === 0) return 0;

  const sql = `
    INSERT INTO jobs (
      external_id, job_title, normalized_title, company_name, company_tier,
      location, country, remote, job_type, apply_link, email, salary,
      posted_date, source, tags, score, description,
      matched_skills, missing_skills, company_category,
      deliverability_score, infrastructure_score
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,
      $18::jsonb,$19::jsonb,$20,$21,$22
    )
    ON CONFLICT (apply_link) DO UPDATE SET
      job_title             = EXCLUDED.job_title,
      normalized_title      = EXCLUDED.normalized_title,
      company_name          = EXCLUDED.company_name,
      company_tier          = EXCLUDED.company_tier,
      location              = EXCLUDED.location,
      country               = EXCLUDED.country,
      remote                = EXCLUDED.remote,
      job_type              = EXCLUDED.job_type,
      salary                = EXCLUDED.salary,
      posted_date           = EXCLUDED.posted_date,
      tags                  = EXCLUDED.tags,
      score                 = EXCLUDED.score,
      description           = COALESCE(NULLIF(EXCLUDED.description, ''), jobs.description),
      matched_skills        = EXCLUDED.matched_skills,
      missing_skills        = EXCLUDED.missing_skills,
      company_category      = COALESCE(NULLIF(EXCLUDED.company_category, ''), jobs.company_category),
      deliverability_score  = EXCLUDED.deliverability_score,
      infrastructure_score  = EXCLUDED.infrastructure_score,
      fetched_at            = NOW()
    RETURNING (xmax = 0) AS inserted
  `;

  const client = await pool.connect();
  let inserted = 0;
  try {
    await client.query('BEGIN');
    for (const j of jobs) {
      await client.query('SAVEPOINT sp_upsert');
      try {
        const res = await client.query(sql, [
          j.external_id || null,
          j.job_title || '',
          j.normalized_title || '',
          j.company_name || '',
          j.company_tier ?? 3,
          j.location || '',
          j.country || '',
          !!j.remote,
          j.job_type || 'Full-time',
          j.apply_link,
          j.email || '',
          j.salary || 'Not specified',
          coercePostedDate(j.posted_date),
          j.source,
          JSON.stringify(j.tags || []),
          j.score ?? 0,
          j.description || '',
          JSON.stringify(j.matched_skills || []),
          JSON.stringify(j.missing_skills || []),
          j.company_category || '',
          j.deliverability_score ?? 0,
          j.infrastructure_score ?? 0
        ]);
        if (res.rows[0]?.inserted) inserted++;
        await client.query('RELEASE SAVEPOINT sp_upsert');
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT sp_upsert');
        logger.warn({ err: err.message, link: j.apply_link }, 'upsert skipped');
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return inserted;
}

async function getJobs({
  source, status, search, remote, country,
  sort = 'score', limit = 50, offset = 0, hours
} = {}) {
  const where = ['1=1'];
  const params = [];

  if (source)  { params.push(source);        where.push(`j.source = $${params.length}`); }
  if (search)  { params.push(`%${search}%`); where.push(`(j.job_title ILIKE $${params.length} OR j.company_name ILIKE $${params.length})`); }
  if (remote === true || remote === 'true') where.push('j.remote = TRUE');
  if (country) { params.push(country);       where.push(`j.country = $${params.length}`); }
  if (hours)   { params.push(hours);         where.push(`j.fetched_at >= NOW() - ($${params.length}::int * INTERVAL '1 hour')`); }

  if (status) {
    if (status === 'unapplied') {
      where.push('a.id IS NULL');
    } else {
      params.push(status);
      where.push(`a.status = $${params.length}`);
    }
  }

  const orderBy =
    sort === 'date'   ? 'COALESCE(j.posted_date, j.fetched_at) DESC' :
    sort === 'recent' ? 'j.fetched_at DESC' :
                        'j.score DESC, COALESCE(j.posted_date, j.fetched_at) DESC';

  params.push(limit);  const limIdx = params.length;
  params.push(offset); const offIdx = params.length;

  const sql = `
    SELECT j.*, a.status AS apply_status, a.applied_at
    FROM jobs j
    LEFT JOIN applications a ON a.job_id = j.id
    WHERE ${where.join(' AND ')}
    ORDER BY ${orderBy}
    LIMIT $${limIdx} OFFSET $${offIdx}
  `;
  const res = await pool.query(sql, params);
  logger.debug({ rows: res.rowCount }, 'db.getJobs');
  return res.rows;
}

async function countJobs({ source, status, search, remote, country, hours } = {}) {
  const where = ['1=1'];
  const params = [];
  if (source)  { params.push(source);        where.push(`j.source = $${params.length}`); }
  if (search)  { params.push(`%${search}%`); where.push(`(j.job_title ILIKE $${params.length} OR j.company_name ILIKE $${params.length})`); }
  if (remote === true || remote === 'true') where.push('j.remote = TRUE');
  if (country) { params.push(country);       where.push(`j.country = $${params.length}`); }
  if (hours)   { params.push(hours);         where.push(`j.fetched_at >= NOW() - ($${params.length}::int * INTERVAL '1 hour')`); }

  if (status) {
    if (status === 'unapplied') {
      where.push('a.id IS NULL');
    } else {
      params.push(status);
      where.push(`a.status = $${params.length}`);
    }
  }

  const res = await pool.query(`
    SELECT COUNT(*)::int AS c
    FROM jobs j
    LEFT JOIN applications a ON a.job_id = j.id
    WHERE ${where.join(' AND ')}
  `, params);
  return res.rows[0].c;
}

async function getJobById(id) {
  const res = await pool.query(`
    SELECT j.*, a.status AS apply_status, a.applied_at
    FROM jobs j LEFT JOIN applications a ON a.job_id = j.id
    WHERE j.id = $1
  `, [id]);
  return res.rows[0] || null;
}

async function getJobCount() {
  const res = await pool.query('SELECT COUNT(*)::int AS c FROM jobs');
  return res.rows[0].c;
}

// Name of the currently-connected database — lets the fetcher, scheduler and
// Jobs API log which DB they're using, so a mismatch is caught immediately.
function dbName() {
  try {
    return decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.replace(/^\//, '')) || '(unknown)';
  } catch {
    return '(unparseable DATABASE_URL)';
  }
}

/**
 * Remove listings no source has returned for `hours`. fetched_at is refreshed on
 * every fetch, so an old posting that is still live stays. Anything the user is
 * tracking stays forever; only skipped/ignored rows may go with their listing.
 */
async function deleteJobsOlderThanHours(hours) {
  const res = await pool.query(`
    DELETE FROM jobs
    WHERE fetched_at < NOW() - ($1::int * INTERVAL '1 hour')
      AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_id = jobs.id AND a.status NOT IN ('skipped','ignored'))
  `, [hours]);
  return res.rowCount;
}

// ─── Applications ───

/** Make sure a row exists without touching the status of one that does. */
async function ensureApplication(jobId, status = 'saved') {
  await pool.query('INSERT INTO applications (job_id, status) VALUES ($1, $2) ON CONFLICT (job_id) DO NOTHING', [jobId, status]);
}

/** Set a job's status. The first applied date is kept when it is set again. */
async function createApplication(jobId, status = 'new') {
  const sent = status === 'applied' || status === 'submitted';
  const appliedSet = sent ? 'NOW()' : 'NULL';
  const res = await pool.query(`
    INSERT INTO applications (job_id, status, applied_at, updated_at)
    VALUES ($1, $2, ${appliedSet}, NOW())
    ON CONFLICT (job_id) DO UPDATE SET
      status = EXCLUDED.status,
      applied_at = COALESCE(applications.applied_at, EXCLUDED.applied_at),
      updated_at = NOW()
    RETURNING id
  `, [jobId, status]);
  return res.rows[0].id;
}

async function updateApplication(id, { status, strategy, error_message, notes, resume_version, applied_at, follow_up_date } = {}) {
  const sets = ['updated_at = NOW()'];
  const params = [];
  if (status !== undefined) {
    params.push(status);
    sets.push(`status = $${params.length}`);
    // Only stamp applied_at automatically when the caller didn't supply one —
    // Phase 6 lets the user record the real date they applied, which is often
    // not "now" (e.g. logging yesterday's applications).
    if ((status === 'applied' || status === 'submitted') && applied_at === undefined) {
      sets.push('applied_at = COALESCE(applications.applied_at, NOW())');
    }
  }
  if (applied_at !== undefined) {
    params.push(applied_at);                       // null clears it …
    sets.push(status === 'applied' || status === 'submitted'
      ? `applied_at = COALESCE($${params.length}::timestamptz, applications.applied_at, NOW())` // … except on a sent application
      : `applied_at = $${params.length}`);
  }
  if (follow_up_date !== undefined) {
    if (!(await hasExtendedApplicationTracking())) {
      const e = new Error('follow-up dates need the opt-in migration: npm run db:migrate:applications');
      e.code = 'MIGRATION_REQUIRED';
      throw e;
    }
    params.push(follow_up_date);                   // null clears it
    sets.push(`follow_up_date = $${params.length}`);
  }
  if (strategy !== undefined) {
    params.push(strategy);
    sets.push(`strategy = $${params.length}`);
  }
  if (error_message !== undefined) {
    params.push(error_message);
    sets.push(`error_message = $${params.length}`);
  }
  if (notes !== undefined) {
    params.push(notes);
    sets.push(`notes = $${params.length}`);
  }
  if (resume_version !== undefined) {
    params.push(resume_version);
    sets.push(`resume_version = $${params.length}`);
  }
  params.push(id);
  await pool.query(`UPDATE applications SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
}

async function updateApplicationByJobId(jobId, patch) {
  const app = (await pool.query('SELECT id FROM applications WHERE job_id = $1', [jobId])).rows[0];
  if (!app) return null;
  await updateApplication(app.id, patch);
  return app.id;
}

/**
 * Applications with the job context the tracking page needs, plus filters.
 *
 * @param status    single status or array of statuses
 * @param minScore  minimum job match score
 * @param company   case-insensitive substring on company name
 * @param search    substring on job title or company
 * @param dateFrom  applied_at >= (inclusive, date)
 * @param dateTo    applied_at <= (inclusive, date)
 */
async function getApplications({
  status, minScore, company, search, dateFrom, dateTo, limit = 200, offset = 0
} = {}) {
  const extended = await hasExtendedApplicationTracking();
  const params = [];
  const where = ['1=1'];

  if (status) {
    const list = Array.isArray(status) ? status : [status];
    if (list.length) { params.push(list); where.push(`a.status = ANY($${params.length})`); }
  }
  if (minScore != null && minScore !== '') { params.push(minScore); where.push(`j.score >= $${params.length}`); }
  if (company) { params.push(`%${company}%`); where.push(`j.company_name ILIKE $${params.length}`); }
  if (search)  { params.push(`%${search}%`);  where.push(`(j.job_title ILIKE $${params.length} OR j.company_name ILIKE $${params.length})`); }
  if (dateFrom) { params.push(dateFrom); where.push(`a.applied_at >= $${params.length}::date`); }
  if (dateTo)   { params.push(dateTo);   where.push(`a.applied_at < ($${params.length}::date + INTERVAL '1 day')`); }

  params.push(limit);  const limIdx = params.length;
  params.push(offset); const offIdx = params.length;

  const res = await pool.query(`
    SELECT a.id, a.job_id, a.status, a.notes, a.strategy, a.resume_version,
           a.applied_at, a.created_at, a.updated_at,
           ${extended ? 'a.follow_up_date' : 'NULL::date AS follow_up_date'},
           j.job_title, j.company_name, j.source, j.apply_link, j.location,
           j.score, j.remote, j.posted_date, j.company_category,
           j.description, j.tags,   -- the match score is computed from these
           j.matched_skills, j.missing_skills, j.normalized_title
      FROM applications a
      JOIN jobs j ON j.id = a.job_id
     WHERE ${where.join(' AND ')}
     ORDER BY a.updated_at DESC
     LIMIT $${limIdx} OFFSET $${offIdx}
  `, params);
  return res.rows;
}

/** One application with the full job record, for the detail view. */
async function getApplicationByJobId(jobId) {
  const extended = await hasExtendedApplicationTracking();
  const res = await pool.query(`
    SELECT j.*,   -- first, so the application's own id and created_at win
           a.id, a.job_id, a.status, a.notes, a.strategy, a.resume_version,
           a.applied_at, a.created_at, a.updated_at,
           ${extended ? 'a.follow_up_date' : 'NULL::date AS follow_up_date'}
      FROM applications a
      JOIN jobs j ON j.id = a.job_id
     WHERE a.job_id = $1
  `, [jobId]);
  return res.rows[0] || null;
}

async function getApplicationStats() {
  const res = await pool.query(`SELECT status, COUNT(*)::int AS count FROM applications GROUP BY status`);
  return res.rows;
}

/**
 * Phase 6 dashboard counters. `appliedStatuses` is passed in from
 * config/applicationStatus.js so the definition of "an application was sent"
 * lives in one place.
 */
async function getApplicationMetrics({ appliedStatuses = [], replyStatuses = [], interviewStatuses = [] } = {}) {
  const res = await pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE a.status = ANY($1) AND a.applied_at::date = CURRENT_DATE)::int          AS applied_today,
      COUNT(*) FILTER (WHERE a.status = ANY($1) AND a.applied_at >= date_trunc('week', CURRENT_DATE))::int  AS applied_week,
      COUNT(*) FILTER (WHERE a.status = ANY($1) AND a.applied_at >= date_trunc('month', CURRENT_DATE))::int AS applied_month,
      COUNT(*) FILTER (WHERE a.status = ANY($1))::int                                                AS applied_total,
      COUNT(*) FILTER (WHERE a.status = ANY($2))::int                                                AS recruiter_replies,
      COUNT(*) FILTER (WHERE a.status = ANY($3))::int                                                AS interviews,
      COUNT(*) FILTER (WHERE a.status = 'offer')::int                                                AS offers,
      COUNT(*) FILTER (WHERE a.status = 'rejected')::int                                             AS rejected,
      COALESCE(ROUND(AVG(j.score) FILTER (WHERE a.status = ANY($1)))::int, 0)                        AS avg_match_score
    FROM applications a
    JOIN jobs j ON j.id = a.job_id
  `, [appliedStatuses, replyStatuses, interviewStatuses]);
  return res.rows[0];
}

/** Automated applications sent today, per source, for the daily limits. */
async function countAutoAppliedToday() {
  const res = await pool.query(`
    SELECT j.source, COUNT(*)::int AS n FROM applications a JOIN jobs j ON j.id = a.job_id
     WHERE a.applied_at >= CURRENT_DATE AND a.strategy NOT IN ('', 'manual', 'auto-fill')
     GROUP BY j.source`);
  return Object.fromEntries(res.rows.map(r => [r.source, r.n]));
}

async function getUnappliedJobs(limit = 50) {
  const res = await pool.query(`
    SELECT j.* FROM jobs j
    LEFT JOIN applications a ON a.job_id = j.id
    WHERE a.id IS NULL
    ORDER BY j.score DESC, COALESCE(j.posted_date, j.fetched_at) DESC
    LIMIT $1
  `, [limit]);
  return res.rows;
}

// ─── Logs ───

async function addLog(applicationId, step, message = '', screenshotPath = '') {
  await pool.query(
    `INSERT INTO application_logs (application_id, step, message, screenshot_path)
     VALUES ($1, $2, $3, $4)`,
    [applicationId, step, message, screenshotPath]
  );
}

async function getLogs(applicationId) {
  const res = await pool.query(
    `SELECT * FROM application_logs WHERE application_id = $1 ORDER BY created_at ASC`,
    [applicationId]
  );
  return res.rows;
}

// ─── Profile ───

async function getProfile() {
  const res = await pool.query('SELECT * FROM user_profile WHERE id = 1');
  return res.rows[0] || null;
}

async function updateProfile(data) {
  const fields = ['full_name','email','phone','location','summary',
                  'skills','experience','education','resume_path',
                  'linkedin_url','github_url','portfolio_url'];
  const sets = ['updated_at = NOW()'];
  const params = [];
  for (const f of fields) {
    if (data[f] !== undefined) {
      const val = Array.isArray(data[f]) ? JSON.stringify(data[f]) : data[f];
      params.push(val);
      sets.push(`${f} = $${params.length}${Array.isArray(data[f]) ? '::jsonb' : ''}`);
    }
  }
  if (params.length === 0) return;
  await pool.query(`UPDATE user_profile SET ${sets.join(', ')} WHERE id = 1`, params);
}

// ─── Tracked companies (CSV-imported referral targets) ───

async function insertTrackedCompany({ name, career_url, ats, stack, dsa_level, hq }) {
  const res = await pool.query(`
    INSERT INTO tracked_companies (name, career_url, ats, stack, dsa_level, hq)
    VALUES ($1, $2, COALESCE(NULLIF($3, ''), 'custom'), $4, $5, $6)
    ON CONFLICT (career_url) DO NOTHING
    RETURNING id
  `, [name, career_url, ats || null, stack || null, dsa_level || null, hq || null]);
  return res.rowCount === 1;
}

async function getTrackedCompanies({ activeOnly = false } = {}) {
  const sql = activeOnly
    ? `SELECT * FROM tracked_companies WHERE active = TRUE ORDER BY name`
    : `SELECT * FROM tracked_companies ORDER BY name`;
  const res = await pool.query(sql);
  return res.rows;
}

async function setTrackedCompanyActive(id, active) {
  const res = await pool.query(
    `UPDATE tracked_companies SET active = $2 WHERE id = $1 RETURNING *`,
    [id, !!active]
  );
  return res.rows[0] || null;
}

// ─── Manual referral leads (hunt page) ───

async function getCustomActiveCompanies() {
  const res = await pool.query(`
    SELECT id, name, hq, career_url
      FROM tracked_companies
     WHERE active = TRUE AND ats = 'custom'
     ORDER BY name
  `);
  return res.rows;
}

async function insertManualJob({ company_id, job_title, job_id, job_url, notes }) {
  const res = await pool.query(`
    INSERT INTO manual_jobs (company_id, job_title, job_id, job_url, notes)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `, [company_id, job_title || null, job_id || null, job_url || null, notes || null]);
  return res.rows[0];
}

async function getManualJobs() {
  const res = await pool.query(`
    SELECT m.id, m.company_id, m.job_title, m.job_id, m.job_url, m.notes, m.created_at,
           c.name AS company_name, c.career_url AS company_career_url
      FROM manual_jobs m
      JOIN tracked_companies c ON c.id = m.company_id
     ORDER BY m.created_at DESC
  `);
  return res.rows;
}

// ─── Resume versions (Phase 11) ───

async function createResumeVersion({ label, job_id, target_company, target_role, notes, content, ats_score, keyword_coverage } = {}) {
  const res = await pool.query(`
    INSERT INTO resume_versions
      (label, job_id, target_company, target_role, notes, content, ats_score, keyword_coverage)
    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
    RETURNING *
  `, [
    label || 'v1',
    job_id || null,
    target_company || '',
    target_role || '',
    notes || '',
    JSON.stringify(content || {}),
    ats_score || 0,
    keyword_coverage || 0
  ]);
  return res.rows[0];
}

async function listResumeVersions({ jobId } = {}) {
  const params = [];
  let where = '1=1';
  if (jobId) { params.push(jobId); where += ` AND job_id = $${params.length}`; }
  const res = await pool.query(`
    SELECT id, label, job_id, target_company, target_role, notes,
           ats_score, keyword_coverage, created_at, updated_at
    FROM resume_versions
    WHERE ${where}
    ORDER BY created_at DESC
  `, params);
  return res.rows;
}

async function getResumeVersion(id) {
  const res = await pool.query('SELECT * FROM resume_versions WHERE id = $1', [id]);
  return res.rows[0] || null;
}

async function updateResumeVersion(id, patch = {}) {
  const fields = ['label','target_company','target_role','notes','content','ats_score','keyword_coverage'];
  const sets = ['updated_at = NOW()'];
  const params = [];
  for (const f of fields) {
    if (patch[f] === undefined) continue;
    const val = f === 'content' ? JSON.stringify(patch[f]) : patch[f];
    params.push(val);
    sets.push(`${f} = $${params.length}${f === 'content' ? '::jsonb' : ''}`);
  }
  if (params.length === 0) return null;
  params.push(id);
  const res = await pool.query(
    `UPDATE resume_versions SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params
  );
  return res.rows[0] || null;
}

async function deleteResumeVersion(id) {
  await pool.query('DELETE FROM resume_versions WHERE id = $1', [id]);
}

async function close() {
  if (pool) await pool.end();
}

module.exports = {
  init,
  query,
  connect,
  connectOnly,
  upsertJobs,
  getJobs,
  countJobs,
  getJobById,
  getJobCount,
  dbName,
  deleteJobsOlderThanHours,
  ensureApplication,
  countAutoAppliedToday,
  createApplication,
  updateApplication,
  updateApplicationByJobId,
  getApplications,
  getApplicationByJobId,
  getApplicationStats,
  getApplicationMetrics,
  hasExtendedApplicationTracking,
  resetApplicationCapabilityCache,
  getUnappliedJobs,
  addLog,
  getLogs,
  getProfile,
  updateProfile,
  insertTrackedCompany,
  getTrackedCompanies,
  setTrackedCompanyActive,
  getCustomActiveCompanies,
  insertManualJob,
  getManualJobs,
  createResumeVersion,
  listResumeVersions,
  getResumeVersion,
  updateResumeVersion,
  deleteResumeVersion,
  close
};
