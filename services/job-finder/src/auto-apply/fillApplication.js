/**
 * Auto-fill orchestrator.
 * - Loads job from DB
 * - Merges DB user_profile with non-PII overrides from src/config/profile.js
 * - Launches visible Playwright, navigates to apply_link
 * - Runs smart-filler + resume upload
 * - STOPS before submit — user reviews and clicks submit in the browser window
 */

const db = require('../db');
const { getPage } = require('./browser');
const { smartFill } = require('./smart-filler');
const { uploadResume } = require('./resume-uploader');
const matchingProfile = require('../config/profile');
const { isApplied } = require('../config/applicationStatus');
const { matchJob } = require('../utils/matcher');
const { getCompanyCategory } = require('../config/companies');

function mergeProfile(dbProfile, cfg) {
  const base = dbProfile || {};
  // Pull current_company from DB experience[0] if it's an array of objects
  let currentCompany = base.current_company || '';
  if (Array.isArray(base.experience) && base.experience.length > 0) {
    const first = base.experience[0];
    if (first && typeof first === 'object' && first.company) currentCompany = first.company;
  }
  return {
    full_name:            base.full_name || '',
    email:                base.email || '',
    phone:                base.phone || '',
    location:             base.location || '',
    summary:              base.summary || '',
    linkedin_url:         base.linkedin_url || '',
    github_url:           base.github_url || '',
    portfolio_url:        base.portfolio_url || '',
    resume_path:          base.resume_path || '',
    current_company:      currentCompany,
    // years_of_experience comes from matching config (non-PII)
    years_of_experience:  cfg.yearsOfExperience
  };
}

async function autoFillJob(jobId, { force = false } = {}) {
  const job = await db.getJobById(jobId);
  if (!job) throw new Error(`Job ${jobId} not found`);
  if (!job.apply_link) throw new Error(`Job ${jobId} has no apply_link`);

  if (isApplied(job.apply_status)) throw new Error('You have already applied to this job');

  const dbProfile = await db.getProfile();
  const profile = mergeProfile(dbProfile, matchingProfile);

  if (!profile.email || !profile.full_name) {
    throw new Error('Profile missing name/email — fill /profile.html first');
  }

  // Eligibility: match ≥ autoApplyMinScore AND company is in an email-infra
  // category. `force` (per-request override) skips the check for one-off fills.
  if (!force) {
    const { score } = matchJob(job, matchingProfile);
    const category = job.company_category || getCompanyCategory(job.company_name) || '';
    const eligible = new Set(matchingProfile.autoApplyCategories || []);
    if (score < matchingProfile.autoApplyMinScore || !eligible.has(category)) {
      throw new Error(
        `Not eligible for auto-fill: match=${score} (min ${matchingProfile.autoApplyMinScore}), ` +
        `category="${category || 'unknown'}". Pass ?force=1 to override.`
      );
    }
  }

  console.log(`[AutoFill] Opening ${job.apply_link}`);
  const page = await getPage();

  try {
    await page.goto(job.apply_link, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
    // Ashby (and other SPA ATSes) mount the form after networkidle. Wait for any
    // text/email input before running the filler — otherwise 0 fields match.
    await page.waitForSelector(
      'input[type="text"], input[type="email"], input[type="tel"], input:not([type]), textarea',
      { timeout: 10_000, state: 'visible' }
    ).catch(() => {});
    await page.waitForTimeout(500);
  } catch (err) {
    console.warn(`[AutoFill] Page load warning: ${err.message}`);
  }

  // Fill fields
  const { filled, log } = await smartFill(page, profile);

  // Upload resume (existing util — handles file input + file-chooser fallback)
  let resumeUploaded = false;
  if (profile.resume_path) {
    try {
      resumeUploaded = await uploadResume(page, profile.resume_path);
    } catch (err) {
      console.warn(`[AutoFill] Resume upload failed: ${err.message}`);
    }
  }

  // Mark job as 'applying' — user still needs to click submit in the browser
  const appId = await db.createApplication(jobId, 'applying');
  await db.updateApplication(appId, { strategy: 'auto-fill' });
  await db.addLog(appId, 'auto-fill', `filled ${filled} fields, resume=${resumeUploaded}`);

  console.log(`[AutoFill] Done. ${filled} fields filled. Awaiting user to review & submit.`);

  return {
    jobId,
    applicationId: appId,
    url: page.url(),
    filled,
    resumeUploaded,
    log,
    waitingForUserSubmit: true,
    instructions: 'Review the form in the browser window and click Submit manually. Then mark as Applied in the dashboard.'
  };
}

module.exports = { autoFillJob };
