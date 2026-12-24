const express = require('express');
const router = express.Router();

// Job sources
const remoteok = require('../services/remoteok');
const remotive = require('../services/remotive');
const arbeitnow = require('../services/arbeitnow');
const jobicy = require('../services/jobicy');
const himalayas = require('../services/himalayas');
const weworkremotely = require('../services/weworkremotely');
const hasjob = require('../services/hasjob');
const hackernews = require('../services/hackernews');
const linkedin = require('../services/linkedin');
const internshala = require('../services/internshala');
const companyPortals = require('../services/companyPortals');

const { filterJobs, extractExperience } = require('../utils/filter');
const { matchJob } = require('../utils/matcher');
const { analyzeJob } = require('../services/intelligence');
const profile = require('../config/profile');
const { getBadge } = require('../config/badges');
const { getCompanyCategory, getCompanyByName, getAllCompanies } = require('../config/companies');

// Build small in-memory lookups for company-attribute filters (verified, ats).
// Recomputed per request — cheap for < 10k companies.
function buildCompanyLookups() {
  const byName = new Map();
  for (const c of getAllCompanies()) {
    byName.set(c.name.toLowerCase(), c);
  }
  return byName;
}
const { exportToExcel } = require('../utils/excelExport');
const { toInt } = require('../utils/params');
const { normalize } = require('../utils/skillMatcher');
const { inferCountry, isIndiaFriendlyLocation } = require('../utils/locationUtils');
const logger = require('../utils/logger');
const db = require('../db');
const sourceHealth = require('../services/sourceHealth');

const { CLOSED_DB_STATUSES } = require('../config/applicationStatus');

function isClosedStatus(s) { return CLOSED_DB_STATUSES.has(s); }

// Queue tiebreakers — read-only views of signals the matcher already produced.
const PRIORITY_RANK = { High: 3, Medium: 2, Low: 1 };
function rankRole(j) { return j.match_breakdown?.role || 0; }
function rankPriority(j) { return PRIORITY_RANK[j.company_priority] || 0; }
function freshness(j) {
  const t = new Date(j.posted_date || j.fetched_at || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

// Naukri, Indeed, Unstop, Startup.jobs and The Muse refuse automated access, so
// they are not fetched. Their adapters are still in src/services.
const jobServices = [
  { name: 'RemoteOK', fetcher: remoteok },
  { name: 'Remotive', fetcher: remotive },
  { name: 'Arbeitnow', fetcher: arbeitnow },
  { name: 'Jobicy', fetcher: jobicy },
  { name: 'Himalayas', fetcher: himalayas },
  { name: 'WeWorkRemotely', fetcher: weworkremotely },
  { name: 'HasJob', fetcher: hasjob },
  { name: 'HackerNews', fetcher: hackernews },
  { name: 'LinkedIn', fetcher: linkedin },
  { name: 'Internshala', fetcher: internshala },
  { name: 'CompanyPortals', fetcher: companyPortals }
];

/**
 * Enrich raw job objects from legacy services with the fields our new schema
 * expects. Legacy services don't set external_id, score, remote, etc.
 */
function enrich(job) {
  if (!job.normalized_title) job.normalized_title = normalize(job.job_title || '');
  if (job.remote === undefined) {
    const hay = `${job.location || ''} ${job.job_title || ''}`.toLowerCase();
    job.remote = /\bremote\b|\bwfh\b/.test(hay);
  }
  if (!job.country) job.country = inferCountry(job.location || '');
  if (job.company_tier == null) job.company_tier = 3;
  if (job.external_id == null && job.apply_link) {
    job.external_id = job.apply_link.replace(/^https?:\/\//, '').slice(0, 255);
  }
  // company_category: prefer the value set by companyPortals; otherwise
  // look it up from the tracked-companies config by display name.
  if (!job.company_category) job.company_category = getCompanyCategory(job.company_name) || '';

  // Compute match once at fetch time so DB columns stay in sync with UI.
  const m = matchJob(job);
  if (job.score == null) job.score = m.score;
  if (job.matched_skills == null) job.matched_skills = m.matchedKeywords;
  if (job.missing_skills == null) job.missing_skills = m.missingKeywords;
  if (job.deliverability_score == null) job.deliverability_score = m.deliverabilityScore;
  if (job.infrastructure_score == null) job.infrastructure_score = m.infrastructureScore;
  return job;
}

// One fetch at a time: the button, the scheduler and an empty database can all
// ask at once, and a second run would only double the load on every source.
let inFlight = null;
let lastRun = null; // { at, sources: [{ name, count, ms, error }] }
function fetchAllJobs() {
  inFlight ??= runFetch().finally(() => { inFlight = null; });
  return inFlight;
}

async function runFetch() {
  const report = [];
  // Each source is saved as soon as it finishes, so one slow site cannot hold up
  // the rest. Saves are queued one after another to avoid lock conflicts.
  let inserted = 0;
  let saving = Promise.resolve();
  const save = rows => {
    saving = saving.then(async () => { inserted += await db.upsertJobs(rows); });
    return saving;
  };
  logger.info({ sources: jobServices.length }, 'fetch all jobs: start');
  const results = await Promise.allSettled(
    jobServices.map(async (svc) => {
      const start = Date.now();
      try {
        const { jobs, error } = await sourceHealth.watch(() => svc.fetcher.fetchJobs());
        report.push({ name: svc.name, count: jobs.length, ms: Date.now() - start, error });
        logger[error ? 'warn' : 'info']({ source: svc.name, count: jobs.length, ms: Date.now() - start, error }, 'source done');
        const rows = jobs.map(j => enrich({ ...j, source: j.source || svc.name }));
        save(rows).catch(() => {}); // reported once, below
        return rows;
      } catch (err) {
        report.push({ name: svc.name, count: 0, ms: Date.now() - start, error: err.message });
        logger.error({ source: svc.name, err: err.message }, 'source failed');
        return [];
      }
    })
  );

  lastRun = { at: new Date().toISOString(), sources: report.sort((a, b) => a.name.localeCompare(b.name)) };
  await sourceHealth.save(lastRun.at, report).catch(err => logger.error({ err: err.message }, 'source report not saved'));

  const allJobs = results
    .filter(r => r.status === 'fulfilled')
    .flatMap(r => r.value);

  logger.info({ total: allJobs.length }, 'fetch all jobs: collected');

  if (allJobs.length > 0) {
    await saving; // throws if the database refused a save
    const totalInDb = await db.getJobCount();
    logger.info(
      { written: inserted, attempted: allJobs.length, totalInDb, db: db.dbName() },
      'fetch all jobs: persisted (jobs written to DB)'
    );
  }
  return allJobs;
}

/**
 * Shared scoring pipeline — the heart of both GET /api/jobs and the Daily Apply
 * Queue. Reads rows from the DB, applies region / company / role filters, scores
 * every survivor, attaches intelligence + a badge, filters by threshold, and
 * returns the sorted list plus per-stage counts. Pagination is left to callers.
 */
async function buildScoredJobs(opts = {}) {
  const {
    source, status, search,
    remote, country, region,
    category, ats, verifiedOnly = false,
    recommendation, readiness,
    matchProfile = null,          // a profile id: only its roles, scored only by it
    relevantOnly = true,          // role gate ON by default: only the profiles' roles
    allRoles = false,             // escape hatch: allRoles=1 shows every fetched role
    sort = 'match',
    hours = 48,
    threshold = profile.minMatchScore ?? 70,
    // Daily Apply Queue rules (Phase 6). Off for the general Jobs list, which
    // still shows everything and labels the applied ones.
    excludeClosed = false,        // drop applied / rejected / withdrawn / skipped
    requireApplyLink = false      // drop rows without a usable application URL
  } = opts;

  const hoursInt = toInt(hours, 48, 1, 24 * 365);
  const filters = {
    source, status, search,
    remote: remote === true || remote === 'true',
    country,
    sort,
    limit: 2000,
    offset: 0,
    hours: hoursInt
  };

  const rawJobs = await db.getJobs(filters);

  // Queue eligibility. Done here rather than in db.getJobs so the SQL stays
  // shared: `status: 'unapplied'` means "no application row at all", which
  // would also hide jobs merely Saved or Selected for later — those must stay
  // in tomorrow's queue.
  const eligible = rawJobs.filter(j => {
    if (requireApplyLink && !/^https?:\/\//i.test(String(j.apply_link || ''))) return false;
    if (excludeClosed && j.apply_status && isClosedStatus(j.apply_status)) return false;
    return true;
  });

  // region=india → keep only India-based or India-friendly remote jobs.
  const regionFiltered = region === 'india'
    ? eligible.filter(j => {
        const c = j.country || inferCountry(j.location || '');
        if (c === 'IN') return true;
        if (c === '' && (j.remote || isIndiaFriendlyLocation(j.location))) return true;
        return false;
      })
    : eligible;

  // Company-attribute filters (category / ats / verifiedOnly).
  const byName = (category || ats || verifiedOnly) ? buildCompanyLookups() : null;
  const companyFiltered = byName
    ? regionFiltered.filter(j => {
        const c = byName.get(String(j.company_name || '').toLowerCase());
        const cat = j.company_category || c?.category || '';
        if (category && cat !== category) return false;
        if (ats && (!c || c.ats !== ats)) return false;
        if (verifiedOnly && !c?.verified) return false;
        return true;
      })
    : regionFiltered;

  const nameLookup = byName || buildCompanyLookups();

  const only = matchProfile ? profile.byId(matchProfile) : null;

  // Role gate: keep only the target role families unless allRoles overrides.
  const roleFiltered = (relevantOnly && !allRoles) ? filterJobs(companyFiltered, null, { profile: only?.id }) : companyFiltered;

  const scored = roleFiltered
    .map(j => {
      const m = only ? matchJob(j, only) : matchJob(j);
      // Registry (undeduped) for accurate priority/category on shared-board
      // companies; nameLookup (poll list) is fine for ats/verified display.
      const companyMeta = nameLookup.get(String(j.company_name || '').toLowerCase())
        || getCompanyByName(j.company_name)
        || {};
      const badge = getBadge(m.score);
      const enriched = {
        ...j,
        experience: extractExperience(j.job_title || '', j.experience || j.description || ''),
        match_score: m.score,
        match_profile: m.profileLabel,
        match_profile_id: m.profileId,
        match_badge: badge.label,
        match_badge_id: badge.id,
        role_family: m.roleFamily ? m.roleFamily.label : '',
        role_family_id: m.roleFamily ? m.roleFamily.id : '',
        company_priority: companyMeta.priority || j.company_priority || '',
        matched_keywords: m.matchedKeywords,
        missing_keywords: m.missingKeywords,
        matched_deliverability: m.matchedDeliverability,
        missing_deliverability: m.missingDeliverability,
        matched_infrastructure: m.matchedInfrastructure,
        missing_infrastructure: m.missingInfrastructure,
        deliverability_score: m.deliverabilityScore,
        infrastructure_score: m.infrastructureScore,
        company_category: j.company_category || companyMeta.category || '',
        match_reason: m.reason,
        match_breakdown: m.breakdown
      };
      enriched.intelligence = analyzeJob(enriched, m, companyMeta);
      return enriched;
    })
    .filter(j => j.match_score >= threshold)
    .filter(j => !recommendation || j.intelligence.recommendation === recommendation)
    .filter(j => !readiness       || j.intelligence.readiness === readiness);

  const sortKey = ['match', 'company', 'date'].includes(sort) ? sort : 'match';
  scored.sort((a, b) => {
    if (sortKey === 'company') return (a.company_name || '').localeCompare(b.company_name || '');
    if (sortKey === 'date') {
      const at = new Date(a.posted_date || a.fetched_at || 0).getTime();
      const bt = new Date(b.posted_date || b.fetched_at || 0).getTime();
      return bt - at;
    }
    // Match score first, then the ordered tiebreakers from Phase 6 §4. Each
    // term reads a signal the matcher already computed — no new scoring, so a
    // 90% always outranks a 71% and these only settle ties.
    return b.match_score - a.match_score
      || rankRole(b) - rankRole(a)                                   // role relevance
      || rankPriority(b) - rankPriority(a)                           // company priority
      || (b.match_breakdown?.experience || 0) - (a.match_breakdown?.experience || 0)
      || (b.match_breakdown?.remote || 0) - (a.match_breakdown?.remote || 0)
      || (b.match_breakdown?.location || 0) - (a.match_breakdown?.location || 0)
      || freshness(b) - freshness(a);                                // newest last
  });

  return {
    scored,
    sortKey,
    stages: {
      rowsFromDb: rawJobs.length,
      afterQueueEligibility: eligible.length,
      afterRegion: regionFiltered.length,
      afterCompanyFilters: companyFiltered.length,
      afterRoleFilter: roleFiltered.length,
      afterScoreAndIntel: scored.length
    }
  };
}

/** The Jobs page filters, shared by the list and the Excel download. */
function readFilters(q) {
  const { source, status, search, remote, country, region, category, ats, recommendation, readiness, sort = 'match' } = q;
  return {
    source, status, search, remote, country, region, category, ats, recommendation, readiness, sort,
    hours: toInt(q.hours, 48, 1, 24 * 365),
    matchProfile: profile.byId(q.profile) ? q.profile : null,
    verifiedOnly: q.verifiedOnly === 'true' || q.verifiedOnly === '1',
    // Role gate is ON by default, so unrelated roles are ignored. relevantOnly=0 or allRoles=1 opens it up.
    allRoles: q.allRoles === 'true' || q.allRoles === '1' || q.relevantOnly === '0' || q.relevantOnly === 'false',
    // Score threshold defaults to profile.minMatchScore (70) — the app hides
    // sub-70 jobs so the user sees a short, high-quality list. Pass ?minScore=0
    // to inspect everything; the match logic is intact (every job still scored).
    threshold: toInt(q.minScore, profile.minMatchScore ?? 70, 0, 100)
  };
}

// GET /api/jobs
router.get('/', async (req, res) => {
  try {
    const filters = readFilters(req.query);
    const {
      source, status, remote, country, region, category, ats, recommendation, readiness, hours,
      verifiedOnly: wantVerifiedOnly, allRoles: wantAllRoles, threshold
    } = filters;
    const lim = toInt(req.query.limit, 50, 1, 200);
    const pg  = toInt(req.query.page, 1, 1);

    const dbCount = await db.getJobCount();
    if (dbCount === 0) await fetchAllJobs();

    const { scored, sortKey, stages } = await buildScoredJobs(filters);

    const total = scored.length;
    const startIdx = (pg - 1) * lim;
    const jobs = scored.slice(startIdx, startIdx + lim);

    logger.info(
      { dbCount, ...stages, returned: jobs.length,
        appliedFilters: {
          region: region || null, category: category || null, ats: ats || null,
          verifiedOnly: wantVerifiedOnly, allRoles: wantAllRoles,
          minScore: threshold, recommendation: recommendation || null, readiness: readiness || null
        } },
      'GET /api/jobs: pipeline result (rows surviving each stage)'
    );

    res.json({
      success: true,
      page: pg,
      limit: lim,
      total,
      count: jobs.length,
      sort: sortKey,
      filters: {
        source:  source   || 'all',
        status:  status   || 'all',
        remote:  remote === 'true',
        country: country  || 'all',
        region:  region   || 'all',
        category: category || 'all',
        ats:      ats      || 'all',
        verifiedOnly:  !!wantVerifiedOnly,
        allRoles:      !!wantAllRoles,
        recommendation: recommendation || 'all',
        readiness:      readiness || 'all',
        profile:        filters.matchProfile || 'all',
        hours,
        experience: `${profile.yearsOfExperience} year`,
        minMatchScore: threshold,
        defaultMinScore: profile.minMatchScore ?? 70,
        autoApplyMinScore: profile.autoApplyMinScore,
        profileRole: profile.role
      },
      jobs
    });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/jobs failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/jobs/daily-queue
// The top N still-unapplied jobs by score — the day's short-list. N is bounded
// by profile.dailyQueue (min 5, max 15); the queue never shows sub-threshold
// jobs. This is the "apply to 5-15 quality jobs a day" surface.
router.get('/daily-queue', async (req, res) => {
  try {
    const dq = profile.dailyQueue || { minSize: 10, maxSize: 20, minScore: 70 };
    const size = toInt(req.query.limit, dq.maxSize, dq.minSize, dq.maxSize);
    const threshold = toInt(req.query.minScore, dq.minScore ?? profile.minMatchScore ?? 70, 0, 100);

    const dbCount = await db.getJobCount();
    if (dbCount === 0) await fetchAllJobs();

    const { scored, stages } = await buildScoredJobs({
      // Phase 6 queue rules: drop anything already applied to / rejected /
      // withdrawn / skipped, and anything without a usable application URL.
      // Jobs merely Saved or Selected stay — shortlisting must not hide them.
      excludeClosed: true,
      requireApplyLink: true,
      region: req.query.region,
      remote: req.query.remote,
      relevantOnly: true,
      matchProfile: profile.byId(req.query.profile) ? req.query.profile : null,
      sort: 'match',
      hours: req.query.hours || 168,   // a week's window so the queue is never empty
      threshold
    });

    const queue = scored.slice(0, size);
    const byBadge = queue.reduce((acc, j) => {
      acc[j.match_badge] = (acc[j.match_badge] || 0) + 1;
      return acc;
    }, {});

    logger.info({ ...stages, queued: queue.length, size, threshold }, 'GET /api/jobs/daily-queue');

    res.json({
      success: true,
      count: queue.length,
      requestedSize: size,
      minScore: threshold,
      eligibleTotal: scored.length,
      byBadge,
      jobs: queue
    });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/jobs/daily-queue failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

/** Where a job can be done from, in the words the Jobs tab shows. */
function remoteScope(j) {
  const c = j.country || inferCountry(j.location || '');
  const hybrid = /\bhybrid\b/i.test(`${j.location || ''} ${j.job_title || ''}`);
  if (j.remote) {
    if (c === 'IN') return 'India remote';
    if (!c || isIndiaFriendlyLocation(j.location)) return 'Remote, open to India';
    return `Remote, ${c} only`;
  }
  if (c === 'IN') return hybrid ? 'India hybrid' : 'India on-site';
  return j.location || 'Location not stated';
}

/** LinkedIn people search for whoever is hiring at this company. */
function hiringManagerUrl(company) {
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} (Founder OR CTO OR "Engineering Manager")`)}`;
}

// GET /api/jobs/top — the day's short list for the Jobs tab: the best
// still-open matches from the last week. Full-time roles that can be done from India lead.
router.get('/top', async (req, res) => {
  try {
    const limit = toInt(req.query.limit, 5, 1, 30);
    if ((await db.getJobCount()) === 0) await fetchAllJobs();
    const { scored } = await buildScoredJobs({ excludeClosed: true, requireApplyLink: true, relevantOnly: true, sort: 'match', hours: toInt(req.query.hours, 168, 1, 24 * 60) });
    const fullTime = j => !/part[\s-]?time|contract|freelance|temporary|intern/i.test(`${j.job_type || ''} ${j.job_title || ''}`);
    const reachable = j => /India|open to India/.test(remoteScope(j));
    const ranked = scored
      // Jobs she can actually take come first; within each group the best match leads.
      .map(j => ({ j, key: (fullTime(j) ? 0 : 2) + (reachable(j) ? 0 : 1) }))
      .sort((a, b) => a.key - b.key || b.j.match_score - a.j.match_score);
    res.json({
      success: true, total: ranked.length, lastFetch: lastRun?.at ?? null,
      jobs: ranked.slice(0, limit).map(({ j }) => ({
        id: j.id, job_title: j.job_title, company_name: j.company_name, location: j.location, source: j.source, posted_date: j.posted_date || j.fetched_at,
        apply_link: j.apply_link, apply_status: j.apply_status || null, match_score: j.match_score, match_badge: j.match_badge, match_profile: j.match_profile,
        role_family: j.role_family, experience: j.experience, job_type: j.job_type || '', full_time: fullTime(j), remote_scope: remoteScope(j),
        india_friendly: reachable(j), matched: (j.matched_keywords || []).slice(1, 6), hiring_manager_url: hiringManagerUrl(j.company_name || '')
      }))
    });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/jobs/top failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/jobs/fetch
router.post('/fetch', async (req, res) => {
  try {
    const all = await fetchAllJobs();
    res.json({
      success: true, fetched: all.length, total_in_db: await db.getJobCount(),
      empty_sources: lastRun.sources.filter(s => !s.count).map(s => s.name)
    });
  } catch (err) {
    logger.error({ err: err.message }, 'POST /api/jobs/fetch failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/jobs/excel — every job matching the same filters as GET /api/jobs
router.get('/excel', async (req, res) => {
  try {
    if ((await db.getJobCount()) === 0) await fetchAllJobs();

    const { scored: jobs } = await buildScoredJobs(readFilters(req.query));
    const buffer = await exportToExcel(jobs);
    const date = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="jobs_${date}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/jobs/excel failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/jobs/sources
router.get('/sources', (_req, res) => {
  res.json({ success: true, count: jobServices.length, sources: jobServices.map(s => s.name), profiles: profile.active.map(p => ({ id: p.id, label: p.label })), lastRun });
});

module.exports = router;
module.exports.fetchAllJobs = fetchAllJobs;
module.exports.jobServices = jobServices;
module.exports.buildScoredJobs = buildScoredJobs;
module.exports.remoteScope = remoteScope;
module.exports.hiringManagerUrl = hiringManagerUrl;
