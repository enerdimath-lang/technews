/**
 * CompanyPortals source — thin wrapper over the multi-ATS runner.
 *
 * Combines:
 *   • static config (src/config/companies.js)
 *   • CSV-imported tracked_companies (loaded via db)
 *
 * and delegates all ATS-specific work to src/services/ats/.
 */

const { getAllCompanies } = require('../config/companies');
const { runAllAts, SUPPORTED_ATS } = require('./ats');
const { boardFromCareerUrl } = require('../utils/atsSlug');
const logger = require('../utils/logger');
const db = require('../db');

const SOURCE_NAME = 'CompanyPortals';

async function loadTrackedCompanies() {
  try {
    const rows = await db.getTrackedCompanies({ activeOnly: true });
    const out = [];
    for (const r of rows) {
      const board = boardFromCareerUrl(r.career_url, r.ats);
      if (!board) {
        logger.warn(
          { company: r.name, ats: r.ats, url: r.career_url },
          'tracked company has no resolvable slug — skipped'
        );
        continue;
      }
      out.push({
        name: r.name,
        ats: String(r.ats).toLowerCase(),
        ...board,
        tier: 3,
        category: '',    // tracked companies aren't categorized in DB
        tracked: true
      });
    }
    return out;
  } catch (err) {
    logger.error({ err: err.message }, 'failed to load tracked_companies');
    return [];
  }
}

async function fetchJobs() {
  const tracked = await loadTrackedCompanies();
  const staticCompanies = getAllCompanies();

  // Dedup by (ats,slug) so a hand-curated entry isn't re-fetched if the same
  // company is also CSV-imported. Then drop anything not runnable.
  const seen = new Set();
  const combined = [...staticCompanies, ...tracked]
    .filter(c => !c.disabled && c.ats && c.slug)
    .filter(c => {
      const key = `${c.ats}:${c.slug}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  // Log unsupported ATSes explicitly (helps when adding a new adapter).
  const unsupportedNames = combined
    .filter(c => !SUPPORTED_ATS.includes(c.ats))
    .map(c => `${c.name} (${c.ats})`);
  if (unsupportedNames.length) {
    logger.warn({ unsupported: unsupportedNames }, 'companies with unsupported ATS — dropping');
  }
  const runnable = combined.filter(c => SUPPORTED_ATS.includes(c.ats));

  // Pre-DB skill gate. ATS boards have no keyword search — they hand back the
  // whole board — so this gate is the only discovery filter on this source.
  //
  // The runner's default (25) is unreachable in practice: across all 715
  // postings the 11 runnable portals currently return, the highest skillMatcher
  // score is 22, so *every* job was dropped before it reached the DB, including
  // titles like "Email Operations Specialist". 10 keeps the gate meaningful
  // (it still discards ~96% of a board as off-topic) while letting genuine
  // email-infra postings through to be scored by the real matching engine.
  const jobs = await runAllAts(runnable, {
    source: SOURCE_NAME,
    minSkillScore: 10
  });

  logger.info({
    jobs: jobs.length,
    companies: runnable.length,
    static: staticCompanies.length,
    tracked: tracked.length
  }, 'company portals total');
  return jobs;
}

module.exports = { fetchJobs };
