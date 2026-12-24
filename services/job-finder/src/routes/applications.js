const express = require('express');
const db = require('../db');
const logger = require('../utils/logger');
const { autoFillJob } = require('../auto-apply/fillApplication');
const { matchJob } = require('../utils/matcher');
const { getBadge } = require('../config/badges');
const { getCompanyByName } = require('../config/companies');
const STATUS = require('../config/applicationStatus');
const { toInt, idParam } = require('../utils/params');

const router = express.Router();
router.param('jobId', idParam);
router.param('id', idParam);

// Application lifecycle statuses. Old-style values are retained for
// backward compatibility with rows written before Phase 9.
const ALLOWED_STATUS = new Set([
  // Legacy / internal
  'new','pending','applying','applied','failed','skipped','ignored','interview',
  // Phase 9 lifecycle
  'saved','auto-filled','submitted',
  'hr-screening','technical-interview','manager-interview','final-interview',
  'offer','rejected','withdrawn',
  // Phase 6 stages — only storable once the opt-in migration has run; requests
  // are rejected before they reach the DB when it hasn't (see assertStorable).
  'selected','recruiter-viewed','recruiter-replied'
]);

const EXTENDED_ONLY = new Set(['selected', 'recruiter-viewed', 'recruiter-replied']);

const REPLY_STATUSES = ['recruiter-replied', 'interview', 'technical-interview',
  'hr-screening', 'manager-interview', 'final-interview', 'offer'];
const INTERVIEW_STATUSES = ['interview', 'technical-interview', 'hr-screening',
  'manager-interview', 'final-interview'];

// Reject a status the current schema can't hold, with an actionable message,
// rather than letting Postgres raise a CHECK violation.
async function assertStorable(status) {
  if (!status || !EXTENDED_ONLY.has(status)) return;
  if (await db.hasExtendedApplicationTracking()) return;
  const e = new Error(
    `status "${status}" needs the opt-in migration — run: npm run db:migrate:applications`
  );
  e.code = 'MIGRATION_REQUIRED';
  throw e;
}

function sendErr(res, err) {
  if (err.code === '23503') return res.status(404).json({ success: false, error: 'job not found' }); // foreign key
  const code = err.code === 'MIGRATION_REQUIRED' ? 409 : err.code === 'BAD_DATE' ? 400 : 500;
  if (code === 500) logger.error({ err: err.message }, 'applications request failed');
  res.status(code).json({ success: false, error: err.message, code: err.code || undefined });
}

// Refuse a follow-up date this database cannot store BEFORE writing anything,
// so the caller can retry without it.
async function assertFollowUp(date) {
  if (!date || await db.hasExtendedApplicationTracking()) return;
  throw Object.assign(new Error('follow-up dates need the opt-in migration: npm run db:migrate:applications'), { code: 'MIGRATION_REQUIRED' });
}

// Save / Skip / Ignore are for jobs not applied to yet: on a sent application
// they would wipe its stage.
function triage(status, message) {
  return async (req, res) => {
    try {
      const jobId = Number(req.params.jobId);
      const existing = await db.getApplicationByJobId(jobId);
      if (existing && STATUS.isApplied(existing.status)) {
        return res.status(409).json({ success: false, code: 'ALREADY_APPLIED', error: `Already tracked as "${STATUS.label(existing.status)}". Change it on the Applications page.` });
      }
      await db.createApplication(jobId, status);
      res.json({ success: true, message });
    } catch (err) { sendErr(res, err); }
  };
}

/** YYYY-MM-DD in the server's timezone (toISOString would shift the day). */
function localDay(v) {
  const d = new Date(v);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// A date the user typed: accept YYYY-MM-DD, reject anything else so a typo
// can't silently become "now" or null.
function parseDate(value, field) {
  if (value === null || value === '') return null;
  if (value === undefined) return undefined;
  const s = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const e = new Error(`${field} must be YYYY-MM-DD`);
    e.code = 'BAD_DATE';
    throw e;
  }
  const d = new Date(`${s}T00:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) { // 2026-02-31 would roll over
    const e = new Error(`${field} is not a real date`);
    e.code = 'BAD_DATE';
    throw e;
  }
  return s;
}

let autoApplyEngine = null;
function setEngine(engine) { setEngineImpl(engine); }
function setEngineImpl(engine) { autoApplyEngine = engine; }

// GET /api/applications/meta — the status vocabulary the UI should offer, and
// whether the extended pipeline is available on this database.
router.get('/meta', async (_req, res) => {
  try {
    const extendedEnabled = await db.hasExtendedApplicationTracking();
    res.json({
      success: true,
      extendedEnabled,
      migrationCommand: 'npm run db:migrate:applications',
      statuses: STATUS.availableStatuses({ extendedEnabled })
        .map(s => ({ id: s.id, label: s.label, db: s.db, order: s.order })),
      unavailable: extendedEnabled ? [] :
        STATUS.STATUSES.filter(s => s.extended).map(s => ({ id: s.id, label: s.label }))
    });
  } catch (err) { sendErr(res, err); }
});

// GET /api/applications/metrics — Phase 6 dashboard counters.
router.get('/metrics', async (_req, res) => {
  try {
    const m = await db.getApplicationMetrics({
      appliedStatuses: [...STATUS.APPLIED_DB_STATUSES],
      replyStatuses: REPLY_STATUSES,
      interviewStatuses: INTERVIEW_STATUSES
    });
    res.json({
      success: true,
      metrics: {
        appliedToday:      m.applied_today,
        applicationsWeek:  m.applied_week,
        applicationsMonth: m.applied_month,
        applicationsTotal: m.applied_total,
        recruiterReplies:  m.recruiter_replies,
        interviews:        m.interviews,
        offers:            m.offers,
        rejected:          m.rejected,
        avgMatchScore:     m.avg_match_score
      }
    });
  } catch (err) { sendErr(res, err); }
});

// GET /api/applications
// Filters: status (repeatable), minScore, company, search, dateFrom, dateTo.
router.get('/', async (req, res) => {
  try {
    const { status, minScore, company, search, dateFrom, dateTo, role, limit, offset } = req.query;
    const statusList = status
      ? (Array.isArray(status) ? status : String(status).split(',').filter(Boolean))
      : undefined;

    const [rows, stats] = await Promise.all([
      db.getApplications({
        status: statusList, minScore: toInt(minScore, undefined, 0, 100), company, search,
        dateFrom: parseDate(dateFrom, 'dateFrom'),
        dateTo: parseDate(dateTo, 'dateTo'),
        limit: toInt(limit, 200, 1, 1000), offset: toInt(offset, 0)
      }),
      db.getApplicationStats()
    ]);

    // Role family is derived, not stored — compute it so the page can filter by
    // it without touching the jobs schema.
    let applications = rows.map(presentApplication);
    if (role) applications = applications.filter(a => a.role_family === role);

    res.json({
      success: true,
      count: applications.length,
      stats,
      roles: [...new Set(applications.map(a => a.role_family).filter(Boolean))].sort(),
      applications
    });
  } catch (err) { sendErr(res, err); }
});

// Shape one row for the tracking table: adds the derived match/badge/role data.
function presentApplication(row) {
  const m = matchJob(row);
  const badge = getBadge(m.score);
  const meta = getCompanyByName(row.company_name) || {};
  return {
    id: row.id,
    job_id: row.job_id,
    company_name: row.company_name,
    job_title: row.job_title,
    match_score: m.score,
    match_badge: badge.label,
    match_badge_id: badge.id,
    role_family: m.roleFamily ? m.roleFamily.label : '',
    company_priority: meta.priority || '',
    company_category: row.company_category || meta.category || '',
    status: row.status,
    status_label: STATUS.label(row.status),
    applied_at: row.applied_at,
    follow_up_date: row.follow_up_date,
    apply_link: row.apply_link,
    location: row.location,
    remote: row.remote,
    posted_date: row.posted_date,
    source: row.source,
    notes: row.notes || '',
    updated_at: row.updated_at,
    is_applied: STATUS.isApplied(row.status)
  };
}

// POST /api/applications/auto-apply/run
router.post('/auto-apply/run', async (req, res) => {
  try {
    if (!autoApplyEngine) return res.status(500).json({ success: false, error: 'engine not initialized' });
    if (!autoApplyEngine.isEnabled()) {
      return res.status(403).json({ success: false, error: 'Auto-apply is off. It submits real applications without a review; set AUTO_APPLY_ENABLED=true in .env to allow it.' });
    }
    const maxApplications = toInt(req.body?.maxApplications, 5, 1, 25);
    autoApplyEngine.run(maxApplications).catch(err => logger.error({ err: err.message }, 'auto-apply error'));
    res.json({ success: true, message: `Auto-apply started (max: ${maxApplications})` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/applications/auto-apply/status
router.get('/auto-apply/status', async (_req, res) => {
  try {
    const running = autoApplyEngine ? autoApplyEngine.isRunning() : false;
    const stats = await db.getApplicationStats();
    res.json({ success: true, enabled: !!autoApplyEngine?.isEnabled(), running, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/applications/:jobId/status  body: { status }
router.patch('/:jobId/status', async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const { status } = req.body || {};
    if (!ALLOWED_STATUS.has(status)) {
      return res.status(400).json({ success: false, error: `status must be one of ${[...ALLOWED_STATUS].join(', ')}` });
    }
    await assertStorable(status);
    await db.createApplication(jobId, status);
    res.json({ success: true, jobId, status });
  } catch (err) { sendErr(res, err); }
});

// GET /api/applications/:jobId/detail — everything needed to answer
// "why did I apply to this?", including the job description and skill gaps.
router.get('/:jobId/detail', async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const row = await db.getApplicationByJobId(jobId);
    if (!row) return res.status(404).json({ success: false, error: 'no application for that job' });

    const m = matchJob(row);
    const badge = getBadge(m.score);
    const meta = getCompanyByName(row.company_name) || {};

    res.json({
      success: true,
      application: {
        id: row.id,
        job_id: row.job_id,
        company_name: row.company_name,
        job_title: row.job_title,
        match_score: m.score,
        match_badge: badge.label,
        match_reason: m.reason,
        match_breakdown: m.breakdown,
        matched_skills: m.matchedKeywords,
        missing_skills: m.missingKeywords,
        matched_deliverability: m.matchedDeliverability,
        missing_deliverability: m.missingDeliverability,
        matched_infrastructure: m.matchedInfrastructure,
        description: row.description || '',
        apply_link: row.apply_link,
        company_priority: meta.priority || '',
        company_category: row.company_category || meta.category || '',
        role_family: m.roleFamily ? m.roleFamily.label : '',
        location: row.location,
        remote: row.remote,
        posted_date: row.posted_date,
        source: row.source,
        salary: row.salary,
        status: row.status,
        status_label: STATUS.label(row.status),
        applied_at: row.applied_at,
        follow_up_date: row.follow_up_date,
        notes: row.notes || '',
        created_at: row.created_at,
        updated_at: row.updated_at
      }
    });
  } catch (err) { sendErr(res, err); }
});

// GET /api/applications/:id/logs
router.get('/:id/logs', async (req, res) => {
  try {
    const logs = await db.getLogs(Number(req.params.id));
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/applications/:jobId/skip
router.post('/:jobId/skip', triage('skipped', 'Job marked as skipped'));

// POST /api/applications/:jobId/save — bookmark a job for later
router.post('/:jobId/save', triage('saved', 'Job saved'));

// POST /api/applications/:jobId/ignore
router.post('/:jobId/ignore', triage('ignored', 'Job ignored'));

// PATCH /api/applications/:jobId
// body: { status?, notes?, resume_version?, applied_at?, follow_up_date? }
router.patch('/:jobId', async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const { status, notes, resume_version } = req.body || {};
    if (status !== undefined && !ALLOWED_STATUS.has(status)) {
      return res.status(400).json({ success: false, error: `status must be one of ${[...ALLOWED_STATUS].join(', ')}` });
    }
    await assertStorable(status);
    const applied_at = parseDate(req.body?.applied_at, 'applied_at');
    const follow_up_date = parseDate(req.body?.follow_up_date, 'follow_up_date');

    await assertFollowUp(follow_up_date);

    // Creates the row when missing; an existing status is left alone, so
    // editing only the notes never changes the stage.
    await db.ensureApplication(jobId, status);
    await db.updateApplicationByJobId(jobId, { status, notes, resume_version, applied_at, follow_up_date });
    const row = await db.getApplicationByJobId(jobId);
    res.json({ success: true, jobId, application: row ? presentApplication(row) : null });
  } catch (err) {
    sendErr(res, err);
  }
});

// POST /api/applications/:jobId/auto-fill
// Opens the job in Playwright, fills the form, uploads resume, stops before submit.
router.post('/:jobId/auto-fill', async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const force = req.query.force === '1' || req.query.force === 'true' || req.body?.force === true;
    const result = await autoFillJob(jobId, { force });
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error({ err: err.message }, 'auto-fill failed');
    res.status(400).json({ success: false, error: err.message });
  }
});

// POST /api/applications/:jobId/applied
// body: { applied_at?: 'YYYY-MM-DD', follow_up_date?: 'YYYY-MM-DD', notes?: string }
//
// This is the "Mark as Applied" action. It is the ONLY thing that sets the
// applied status — fetching a job never does, and neither does opening the
// apply link. Idempotent: marking twice keeps the original applied date.
router.post('/:jobId/applied', async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const job = await db.getJobById(jobId);
    if (!job) return res.status(404).json({ success: false, error: 'job not found' });

    const existing = await db.getApplicationByJobId(jobId);
    if (existing && STATUS.isApplied(existing.status)) {
      return res.status(409).json({
        success: false,
        error: `already applied on ${existing.applied_at ? localDay(existing.applied_at) : 'an earlier date'}`,
        code: 'ALREADY_APPLIED',
        application: presentApplication(existing)
      });
    }

    const applied_at = parseDate(req.body?.applied_at, 'applied_at');
    const follow_up_date = parseDate(req.body?.follow_up_date, 'follow_up_date');
    const notes = req.body?.notes;
    await assertFollowUp(follow_up_date);

    const appId = await db.createApplication(jobId, 'applied');
    await db.updateApplication(appId, {
      status: 'applied',
      strategy: 'manual',
      applied_at: applied_at === undefined ? undefined : applied_at,
      follow_up_date,
      notes
    });

    const row = await db.getApplicationByJobId(jobId);
    res.json({ success: true, message: 'Marked as applied', application: presentApplication(row) });
  } catch (err) {
    sendErr(res, err);
  }
});

module.exports = router;
module.exports.setEngine = setEngine;
