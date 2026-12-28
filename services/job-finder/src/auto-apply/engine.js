const db = require('../db');
const { getPage, closeBrowser, randomDelay } = require('./browser');
const { getPortalConfig } = require('../config/portals');
const { filterJobs } = require('../utils/filter');
const { matchJob } = require('../utils/matcher');
const { getCompanyCategory } = require('../config/companies');
const matchingProfile = require('../config/profile');

// Strategy registry
const strategies = {
  internshala: new (require('./strategies/internshala'))(),
  naukri: new (require('./strategies/naukri'))(),
  linkedin: new (require('./strategies/linkedin'))(),
  indeed: new (require('./strategies/indeed'))(),
  unstop: new (require('./strategies/unstop'))(),
  generic: new (require('./strategies/generic'))()
};

let running = false;

/** Off unless the user opts in: this sends applications nobody has reviewed. */
function isEnabled() {
  return process.env.AUTO_APPLY_ENABLED === 'true';
}

// A click on "Submit" proves nothing — the form may have shown an error. Only
// the site's own confirmation counts as applied.
const CONFIRMED = /application (?:has been |was )?(?:successfully )?(?:submitted|received|sent)|(?:successfully|already) applied|thank(?:s| you) for (?:applying|your application)|we(?:'ve| have) received your application/i;
async function sawConfirmation(page) {
  for (const p of page.context().pages()) {
    const text = await p.evaluate(() => document.body?.innerText || '').catch(() => '');
    if (CONFIRMED.test(text)) return true;
  }
  return false;
}

function isRunning() {
  return running;
}

function getStrategy(source) {
  const key = source.toLowerCase();
  return strategies[key] || strategies.generic;
}

async function run(maxApplications = 10) {
  if (!isEnabled()) {
    console.log('[Engine] Auto-apply is off (AUTO_APPLY_ENABLED is not true)');
    return;
  }
  if (running) {
    console.log('[Engine] Already running, skipping');
    return;
  }

  running = true;
  console.log(`[Engine] Starting auto-apply (max: ${maxApplications})`);

  try {
    const dbProfile = await db.getProfile();
    if (!dbProfile || !dbProfile.full_name || !dbProfile.email) {
      console.log('[Engine] Profile incomplete. Please fill in your profile first.');
      return;
    }

    const rawUnapplied = await db.getUnappliedJobs(maxApplications * 20);
    // Hard filters (role/exp/stack) then the main profile's score: jobs found by
    // the other profiles are for applying by hand.
    const hardFiltered = filterJobs(rawUnapplied, null, { profile: matchingProfile.id });
    const eligibleCategories = new Set(matchingProfile.autoApplyCategories || []);
    const unappliedJobs = hardFiltered
      .map(j => ({ ...j, __match: matchJob(j, matchingProfile).score }))
      .filter(j => j.__match >= matchingProfile.autoApplyMinScore)
      // Only auto-apply to jobs in the Email Infrastructure category set.
      .filter(j => {
        const cat = j.company_category || getCompanyCategory(j.company_name) || '';
        return eligibleCategories.has(cat);
      })
      .sort((a, b) => b.__match - a.__match);

    console.log(`[Engine] ${rawUnapplied.length} unapplied, ${hardFiltered.length} pass filters, ${unappliedJobs.length} ≥ match ${matchingProfile.autoApplyMinScore} AND in email-infra category`);

    if (unappliedJobs.length === 0) {
      console.log('[Engine] No high-match, email-infra unapplied jobs found');
      return;
    }

    // Daily limits count today's earlier runs too
    const dailyCounts = await db.countAutoAppliedToday();
    let applied = 0;

    for (const job of unappliedJobs) {
      if (applied >= maxApplications) break;

      const portalCfg = getPortalConfig(job.source);
      if (!portalCfg.enabled) {
        continue; // left in the feed for the user to apply by hand
      }

      // Check daily limit
      const sourceKey = job.source;
      dailyCounts[sourceKey] = (dailyCounts[sourceKey] || 0) + 1;
      if (dailyCounts[sourceKey] > portalCfg.dailyLimit) continue;

      let page = null;
      try {
        const applicationId = await db.createApplication(job.id, 'applying');
        if (!applicationId) continue;

        const strategy = getStrategy(job.source);
        await db.updateApplication(applicationId, { strategy: strategy.name });

        page = await getPage();
        console.log(`[Engine] Applying to: ${job.job_title} at ${job.company_name} (${job.source})`);

        const result = await strategy.apply(page, job, dbProfile, applicationId);

        if (result.success && !(await sawConfirmation(page))) {
          result.success = false;
          result.reason = 'No confirmation from the site. Check there before applying again.';
        }

        if (result.success) {
          await db.updateApplication(applicationId, { status: 'applied' });
          applied++;
          console.log(`[Engine] Successfully applied (${applied}/${maxApplications})`);
        } else {
          const failStatus = result.reason === 'already_applied' ? 'skipped' : 'failed';
          await db.updateApplication(applicationId, {
            status: failStatus,
            error_message: result.reason || 'unknown'
          });
        }
      } catch (error) {
        console.error(`[Engine] Error applying to ${job.job_title}:`, error.message);
        try {
          await db.updateApplicationByJobId(job.id, { status: 'failed', error_message: error.message });
        } catch (e) { /* ignore */ }
      } finally {
        if (page) {
          try { await page.close(); } catch (e) { /* ignore */ }
        }
      }

      // Random delay between applications
      if (applied < maxApplications) {
        const [min, max] = portalCfg.delayRange;
        await randomDelay(min, max);
      }
    }

    console.log(`[Engine] Auto-apply complete. Applied: ${applied}/${maxApplications}`);
  } catch (error) {
    console.error('[Engine] Fatal error:', error.message);
  } finally {
    running = false;
    try { await closeBrowser(); } catch (e) { /* ignore */ }
  }
}

module.exports = { run, isRunning, isEnabled };
