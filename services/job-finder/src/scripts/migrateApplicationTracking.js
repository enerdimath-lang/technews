#!/usr/bin/env node
/**
 * Applies the OPT-IN Phase 6 application-tracking migration.
 *
 *   npm run db:migrate:applications
 *
 * Adds applications.follow_up_date and widens the status CHECK constraint to
 * allow 'selected', 'recruiter-viewed' and 'recruiter-replied'.
 *
 * Additive only — no column is dropped, renamed or retyped, no data is deleted,
 * and the `jobs` table is not touched. Safe to run more than once.
 *
 * db.init() re-applies this automatically on every later startup (schema.sql
 * would otherwise restore the narrower constraint), so this is a one-time step.
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../db');
const logger = require('../utils/logger');

const MIGRATION = path.join(__dirname, '..', 'db', 'migrations', '002_application_tracking.sql');

(async () => {
  await db.init();

  const before = await db.hasExtendedApplicationTracking();
  if (before) {
    console.log('Already applied — extended application tracking is active.');
    await db.close();
    return;
  }

  console.log('Applying 002_application_tracking.sql …');
  await db.query(fs.readFileSync(MIGRATION, 'utf-8'));
  db.resetApplicationCapabilityCache();

  const after = await db.hasExtendedApplicationTracking();
  if (!after) throw new Error('migration ran but follow_up_date is still missing');

  const counts = await db.query('SELECT COUNT(*)::int AS n FROM applications');
  console.log('OK — follow_up_date added, status list widened.');
  console.log(`   existing applications preserved: ${counts.rows[0].n}`);
  console.log('   new stages available: Selected, Recruiter Viewed, Recruiter Replied');

  await db.close();
})().catch(err => {
  logger.error({ err: err.message }, 'application-tracking migration failed');
  console.error('FAILED:', err.message);
  process.exit(1);
});
