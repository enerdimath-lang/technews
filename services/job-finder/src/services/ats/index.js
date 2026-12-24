/**
 * Multi-ATS collection framework.
 *
 * Every ATS in `ADAPTERS` implements the same contract:
 *   { key, displayName, fetch(company) → { jobs, notModified } }
 *
 * `runAllAts(companies, opts)`
 *   1. Iterates every company with p-limit concurrency (default 4).
 *   2. Looks up the right adapter via `company.ats`.
 *   3. Wraps each fetch in a try/catch — one bad ATS never poisons the batch.
 *   4. Normalizes into full job rows (see normalize()).
 *   5. Deduplicates by `external_id` first, then by `apply_link`.
 *   6. Emits a structured summary log.
 *
 * Runner options:
 *   { concurrency, minSkillScore, source }  — all optional, sensible defaults.
 */

const pLimit = require('p-limit');
const logger = require('../../utils/logger');
const { problem } = require('../sourceHealth');
const { scoreText, normalize: normalizeText } = require('../../utils/skillMatcher');
const { scoreJob } = require('../../utils/scoring');
const { isTargetRole } = require('../../config/roleFamilies');
const { inferCountry } = require('../../utils/locationUtils');

const greenhouse      = require('./greenhouse');
const lever           = require('./lever');
const ashby           = require('./ashby');
const workable        = require('./workable');
const smartrecruiters = require('./smartrecruiters');
const teamtailor      = require('./teamtailor');
const bamboohr        = require('./bamboohr');
const personio        = require('./personio');
const workday         = require('./workday');

const ADAPTERS = Object.freeze({
  [greenhouse.key]:      greenhouse,
  [lever.key]:           lever,
  [ashby.key]:           ashby,
  [workable.key]:        workable,
  [smartrecruiters.key]: smartrecruiters,
  [teamtailor.key]:      teamtailor,
  [bamboohr.key]:        bamboohr,
  [personio.key]:        personio,
  [workday.key]:         workday
});

const SUPPORTED_ATS = Object.keys(ADAPTERS);

const DEFAULTS = {
  concurrency:   4,
  minSkillScore: 25,           // drop obviously off-topic postings pre-DB
  source:        'CompanyPortals'
};

// A 304 means "same jobs as last time". Returning those jobs again refreshes
// their last-seen time; returning nothing would let live listings expire.
const lastKept = new Map();

function inferRemote(location = '', title = '', description = '') {
  const hay = `${location} ${title} ${description}`.toLowerCase();
  return /\bremote\b|\bwork[\s-]?from[\s-]?home\b|\bwfh\b/.test(hay);
}

// Turn an adapter's NormalizedJob + its company metadata into the full
// row-shape that db.upsertJobs expects.
function toJobRow(raw, company, source) {
  const job = {
    external_id:      raw.external_id ? `${company.ats}:${raw.external_id}` : null,
    job_title:        raw.title,
    normalized_title: normalizeText(raw.title || ''),
    company_name:     company.name,
    company_tier:     company.tier || 3,
    company_category: company.category || '',
    location:         raw.location || 'Not specified',
    country:          inferCountry(raw.location),
    remote:           inferRemote(raw.location, raw.title, raw.description),
    job_type:         'Full-time',
    apply_link:       raw.apply_link,
    email:            '',
    salary:           'Not specified',
    posted_date:      raw.posted_date,
    source,
    tags:             raw.tags || [],
    description:      raw.description || ''
  };
  job.score = scoreJob(job);
  return job;
}

/**
 * Run every supplied company through its declared ATS. Returns a flat array
 * of normalized job rows (already dedup-ed within this run).
 */
async function runAllAts(companies, opts = {}) {
  const { concurrency, minSkillScore, source } = { ...DEFAULTS, ...opts };
  const limit = pLimit(concurrency);
  const t0 = Date.now();

  // Per-run counters for the summary log.
  const stats = {
    companies:      companies.length,
    unsupported:    0,
    notModified:    0,
    skippedLowSkill:0,
    fetched:        0,
    failed:         0,
    dedup:          0
  };

  const tasks = companies.map(c => limit(async () => {
    const adapter = ADAPTERS[c.ats];
    if (!adapter) {
      stats.unsupported++;
      logger.warn({ company: c.name, ats: c.ats }, 'ats not supported — skipped');
      return [];
    }
    const start = Date.now();
    try {
      const { jobs: raw, notModified } = await adapter.fetch(c);
      if (notModified) {
        stats.notModified++;
        logger.info({ company: c.name, ats: c.ats, ms: Date.now() - start }, 'ats 304 — unchanged');
        return lastKept.get(`${c.ats}:${c.slug}`) || [];
      }
      const kept = [];
      for (const r of raw) {
        if (!r.apply_link) continue;
        const blob = `${r.title} ${r.description} ${(r.tags || []).join(' ')}`;
        const { score: skill } = scoreText(blob);
        // The skill score only knows email work, so a title we look for also passes.
        if (skill < minSkillScore && !isTargetRole(r.title, blob)) { stats.skippedLowSkill++; continue; }
        kept.push(toJobRow(r, c, source));
      }
      lastKept.set(`${c.ats}:${c.slug}`, kept);
      stats.fetched += kept.length;
      logger.info({
        company: c.name, ats: c.ats, total: raw.length, kept: kept.length, ms: Date.now() - start
      }, 'ats fetch');
      return kept;
    } catch (err) {
      stats.failed++;
      logger.error({
        company: c.name, ats: c.ats, ms: Date.now() - start, err: err.message
      }, 'ats fetch failed');
      problem(`[${c.name}] ${c.name}: ${err.message}`);
      return [];   // continue processing remaining companies
    }
  }));

  const perCompany = await Promise.all(tasks);
  const all = perCompany.flat();

  // Dedup: external_id first (strongest), then apply_link.
  const byExternal = new Map();
  const byLink = new Set();
  const deduped = [];
  for (const j of all) {
    if (j.external_id && byExternal.has(j.external_id)) { stats.dedup++; continue; }
    if (j.apply_link && byLink.has(j.apply_link))         { stats.dedup++; continue; }
    if (j.external_id) byExternal.set(j.external_id, true);
    if (j.apply_link)  byLink.add(j.apply_link);
    deduped.push(j);
  }

  logger.info({ ...stats, jobs: deduped.length, ms: Date.now() - t0 }, 'ats run complete');
  return deduped;
}

module.exports = {
  ADAPTERS,
  SUPPORTED_ATS,
  runAllAts,
  toJobRow,
  inferRemote
};
