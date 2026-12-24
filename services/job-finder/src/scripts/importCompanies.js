#!/usr/bin/env node
/**
 * CSV → tracked_companies importer.
 *
 *   node src/scripts/importCompanies.js "path/to/file.csv"
 *
 * CSV header (case-insensitive): company_name, career_url, ats, stack, dsa_level, hq
 *
 * Duplicates (same career_url) are skipped via ON CONFLICT DO NOTHING. The
 * tally at the end reports imported vs skipped vs errors.
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { csvToObjects } = require('../utils/csvParser');

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node src/scripts/importCompanies.js "path/to/file.csv"');
    process.exit(1);
  }
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    console.error(`File not found: ${abs}`);
    process.exit(1);
  }

  await db.init();

  const text = fs.readFileSync(abs, 'utf-8');
  const rows = csvToObjects(text);
  console.log(`Parsed ${rows.length} rows from ${abs}`);

  let imported = 0, skipped = 0, errors = 0;
  for (const r of rows) {
    const name = r.company_name || r.name;
    const career_url = r.career_url || r.url;
    if (!name || !career_url) {
      console.warn(`  skipped (missing name/url): ${JSON.stringify(r)}`);
      errors++;
      continue;
    }
    try {
      const inserted = await db.insertTrackedCompany({
        name,
        career_url,
        ats: r.ats || 'custom',
        stack: r.stack || null,
        dsa_level: r.dsa_level || null,
        hq: r.hq || null
      });
      if (inserted) imported++; else skipped++;
    } catch (err) {
      console.error(`  error (${name}): ${err.message}`);
      errors++;
    }
  }

  console.log('─────────────────────────────');
  console.log(`Imported:             ${imported}`);
  console.log(`Skipped (duplicates): ${skipped}`);
  if (errors) console.log(`Errors:               ${errors}`);

  await db.close();
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
