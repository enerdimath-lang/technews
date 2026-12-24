#!/usr/bin/env node
/** Creates the Outbound OS tables and seeds the 30-day plan. Safe to re-run. */
require('dotenv').config();
const db = require('../db');
const outbound = require('../outbound/index.ts');

(async () => {
  await db.init();
  await outbound.migrate();
  const { rows } = await db.query('SELECT count(*)::int AS n FROM daily_learning_plan');
  console.log(`OK: outbound tables ready, ${rows[0].n} lessons seeded.`);
  await db.close();
})().catch(err => { console.error('FAILED:', err.message); process.exit(1); });
