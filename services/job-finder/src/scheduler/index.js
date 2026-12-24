const cron = require('node-cron');
const db = require('../db');
const logger = require('../utils/logger');
const backup = require('../services/backup');
const digest = require('../services/digest');

// Listings are kept for 30 days after a source last returned them: the longest
// window the Jobs page offers. Tracked applications are never purged.
const RETENTION_HOURS = 30 * 24;

let fetchAllJobs = null;
let autoApplyEngine = null;

function init(deps = {}) {
  const options = process.env.CRON_TIMEZONE ? { timezone: process.env.CRON_TIMEZONE } : {};
  fetchAllJobs = deps.fetchAllJobs;
  autoApplyEngine = deps.autoApplyEngine;

  // Every 4 hours 6AM-10PM: incremental fetch
  cron.schedule('0 6,10,14,18,22 * * *', async () => {
    logger.info('[scheduler] fetch tick');
    try { if (fetchAllJobs) await fetchAllJobs(); }
    catch (err) { logger.error({ err: err.message }, '[scheduler] fetch failed'); }
  }, options);

  // Back up now if the last one is old, then check each hour: a computer that
  // is off at a fixed time would otherwise never get a backup.
  backup.ensureRecent();
  cron.schedule('35 * * * *', () => { backup.ensureRecent(); }, options);

  cron.schedule('*/10 * * * *', () => {
    digest.sendIfDue().catch(err => logger.error({ err: err.message }, '[scheduler] summary email failed'));
  }, options);

  // Hourly purge of listings no source has returned for 30 days
  cron.schedule('5 * * * *', async () => {
    try {
      await backup.ensureRecent(); // never delete before there is a copy
      const deleted = await db.deleteJobsOlderThanHours(RETENTION_HOURS);
      if (deleted > 0) logger.info({ deleted }, '[scheduler] purged stale jobs');
    } catch (err) {
      logger.error({ err: err.message }, '[scheduler] purge failed');
    }
  }, options);

  // Daily midnight refresh: one guaranteed full refetch per day
  cron.schedule('0 0 * * *', async () => {
    logger.info('[scheduler] midnight refresh');
    try {
      if (fetchAllJobs) await fetchAllJobs();
      const deleted = await db.deleteJobsOlderThanHours(RETENTION_HOURS);
      logger.info({ deleted }, '[scheduler] midnight refresh done');
    } catch (err) {
      logger.error({ err: err.message }, '[scheduler] midnight refresh failed');
    }
  }, options);

  // Weekdays 10:30 AM: auto-apply batch. Sends real applications, so it only
  // runs when the user has turned it on.
  if (autoApplyEngine?.isEnabled()) {
    cron.schedule('30 10 * * 1-5', async () => {
      try { await autoApplyEngine.run(10); }
      catch (err) { logger.error({ err: err.message }, '[scheduler] auto-apply failed'); }
    }, options);
  }

  logger.info('[scheduler] initialized');
}

module.exports = { init };
