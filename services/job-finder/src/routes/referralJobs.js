const express = require('express');
const router = express.Router();

const db = require('../db');
const { filterJobs } = require('../utils/filter');
const { matchJob } = require('../utils/matcher');
const { inferCountry, isIndiaFriendlyLocation } = require('../utils/locationUtils');
const { exportReferralExcel } = require('../utils/excelExport');
const { toInt } = require('../utils/params');
const profile = require('../config/profile');
const logger = require('../utils/logger');

const REFERRAL_MIN_SCORE = 60;
const REFERRAL_MAX_AGE_HOURS = 48;

let fetchAllJobs = null;
function setFetchAllJobs(fn) { fetchAllJobs = fn; }

function stripAtsPrefix(id) {
  if (!id) return id;
  const s = String(id);
  const idx = s.indexOf(':');
  return idx === -1 ? s : s.slice(idx + 1);
}

function withinAgeWindow(postedDate, hours) {
  if (postedDate == null || postedDate === '') return true;
  const t = new Date(postedDate).getTime();
  if (isNaN(t)) return true;
  return t >= Date.now() - hours * 3600 * 1000;
}

async function loadReferralJobs({ hours = 48, region = 'india' } = {}) {
  if ((await db.getJobCount()) === 0 && fetchAllJobs) {
    await fetchAllJobs();
  }

  const rawJobs = await db.getJobs({
    sort: 'score',
    limit: 2000,
    offset: 0,
    hours
  });

  const regionFiltered = region === 'india'
    ? rawJobs.filter(j => {
        const c = j.country || inferCountry(j.location || '');
        if (c === 'IN') return true;
        if (c === '' && (j.remote || isIndiaFriendlyLocation(j.location))) return true;
        return false;
      })
    : rawJobs;

  // Drop jobs posted more than 48h ago. Null/missing posted_date is kept —
  // some adapters don't expose it, and the DB's fetched_at window already
  // bounds those.
  const recencyFiltered = regionFiltered.filter(j => withinAgeWindow(j.posted_date, REFERRAL_MAX_AGE_HOURS));

  const scored = filterJobs(recencyFiltered)
    .map(j => {
      const m = matchJob(j);
      return { job: j, score: m.score };
    })
    .filter(x => x.score >= REFERRAL_MIN_SCORE)
    .sort((a, b) => b.score - a.score);

  return scored.map(({ job, score }) => ({
    job_id: stripAtsPrefix(job.external_id) || String(job.id),
    job_title: job.job_title,
    company_name: job.company_name,
    location: job.location,
    match_score: score,
    apply_link: job.apply_link,
    posted_date: job.posted_date
  }));
}

router.get('/', async (req, res) => {
  try {
    const hours = toInt(req.query.hours, 48, 1, 24 * 365);
    const region = req.query.region || 'india';
    const jobs = await loadReferralJobs({ hours, region });
    res.json({
      success: true,
      count: jobs.length,
      filters: { hours, region, minMatchScore: REFERRAL_MIN_SCORE, profileRole: profile.role },
      jobs
    });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/referral-jobs failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/excel', async (req, res) => {
  try {
    const hours = toInt(req.query.hours, 48, 1, 24 * 365);
    const region = req.query.region || 'india';
    const jobs = await loadReferralJobs({ hours, region });
    const buffer = await exportReferralExcel(jobs);
    const date = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="referral_jobs_${date}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/referral-jobs/excel failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/fetch', async (_req, res) => {
  try {
    if (!fetchAllJobs) return res.status(503).json({ success: false, error: 'fetcher not wired' });
    const all = await fetchAllJobs();
    res.json({ success: true, fetched: all.length });
  } catch (err) {
    logger.error({ err: err.message }, 'POST /api/referral-jobs/fetch failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
module.exports.setFetchAllJobs = setFetchAllJobs;
