#!/usr/bin/env node
/**
 * One-shot fixer for tracked_companies rows whose ATS/career_url were
 * wrong in the original CSV import. Switches affected rows to ats='custom'
 * (so the fetcher skips them rather than 404-ing) and points career_url
 * at the company's real careers page for human reference.
 *
 * Also re-activates a small set of rows that were already verified working
 * (Postman, Volopay, Zenoti) but may have been turned off by an earlier
 * verifyCompanySlugs run.
 *
 *   node src/scripts/fixCompanySlugs.js
 *
 * Idempotent — re-running it just sets the same values again.
 */

require('dotenv').config();
const db = require('../db');

// (name, career_url, ats) → switched to ats='custom' because the original CSV
// pointed at greenhouse/lever/etc. but the company actually self-hosts.
const FIXES = [
  ['BrowserStack', 'https://www.browserstack.com/careers',         'custom'],
  ['Darwinbox',    'https://careers.darwinbox.com/',                'custom'],
  ['Chargebee',    'https://www.chargebee.com/careers/',            'custom'],
  ['MoEngage',     'https://www.moengage.com/careers/',             'custom'],
  ['Clevertap',    'https://clevertap.com/careers/',                'custom'],
  ['Whatfix',      'https://www.whatfix.com/careers/',              'custom'],
  ['Sprinklr',     'https://www.sprinklr.com/careers/',             'custom'],
  ['Mindtickle',   'https://www.mindtickle.com/careers/',           'custom'],
  ['WebEngage',    'https://www.webengage.com/careers/',            'custom'],
  ['Shiprocket',   'https://www.shiprocket.in/careers/',            'custom'],
  ['Innovaccer',   'https://www.innovaccer.com/company/careers/',   'custom'],
  ['Freshworks',   'https://www.freshworks.com/company/careers/',   'custom']
];

// Reactivate these in addition to the ones being fixed above. They were
// already verified working — only their `active` flag may have drifted.
const ALREADY_WORKING = ['Postman', 'Volopay', 'Zenoti'];

async function main() {
  await db.init();
  const client = await db.connect();

  let urlUpdates = 0;
  let reactivated = 0;
  const missing = [];

  try {
    await client.query('BEGIN');

    for (const [name, careerUrl, ats] of FIXES) {
      const res = await client.query(
        `UPDATE tracked_companies
            SET career_url = $1,
                ats        = $2,
                active     = TRUE
          WHERE name = $3`,
        [careerUrl, ats, name]
      );
      if (res.rowCount === 0) {
        missing.push(name);
        console.log(`  ?? ${name.padEnd(20)} not found in DB`);
      } else {
        urlUpdates += res.rowCount;
        console.log(`  ✓  ${name.padEnd(20)} → ${ats.padEnd(8)} ${careerUrl}`);
      }
    }

    const res2 = await client.query(
      `UPDATE tracked_companies SET active = TRUE WHERE name = ANY($1::text[])`,
      [ALREADY_WORKING]
    );
    reactivated = res2.rowCount;

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  console.log('─────────────────────────────');
  console.log(`URL/ATS updates:   ${urlUpdates}/${FIXES.length}`);
  console.log(`Reactivated extras: ${reactivated}/${ALREADY_WORKING.length}  (${ALREADY_WORKING.join(', ')})`);
  if (missing.length) {
    console.log(`Not found in DB:   ${missing.join(', ')}`);
  }

  await db.close();
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
