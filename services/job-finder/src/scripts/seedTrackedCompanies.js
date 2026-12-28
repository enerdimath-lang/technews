#!/usr/bin/env node
/**
 * Seed the `tracked_companies` DB table (used by the Companies page) from a
 * canonical JSON file.
 *
 * The DB schema stores only a subset of the metadata carried in the seed
 * file — see `data/seeds/tracked-companies-email-infra.json` for the full
 * shape. Fields that don't fit the schema (website, remoteFriendly, priority,
 * verified) are logged but not persisted. This is deliberate: the phase
 * requirements say "keep the company schema unchanged."
 *
 * Field mapping (seed → DB):
 *   name           → name
 *   careers        → career_url
 *   ats            → ats                (greenhouse | lever | ashby | workable | smartrecruiters | custom)
 *   category       → stack              (re-uses the legacy `stack` column as a category slot)
 *   country        → hq
 *   verified/website/priority/remoteFriendly → dropped (schema has no slot)
 *
 * Usage:
 *   npm run db:seed:companies                          # additive (skips dupes by career_url)
 *   npm run db:seed:companies:reset                    # DELETE FROM tracked_companies first
 *   node src/scripts/seedTrackedCompanies.js --dry-run # parse + validate, no writes
 *   node src/scripts/seedTrackedCompanies.js --file path/to/seed.json
 *
 * Safety
 *   • `--reset` also cascades to manual_jobs (FK ON DELETE CASCADE), so any
 *     hand-curated referral leads under the old companies are lost. The
 *     script asks for confirmation unless stdin isn't a TTY (CI / npm run).
 *   • Never touches src/config/companies.js — that's a separate crawler config.
 *   • Never modifies the DB schema.
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const db = require('../db');

const DEFAULT_SEED = path.join(__dirname, '..', '..', 'data', 'seeds', 'tracked-companies-email-infra.json');
const SUPPORTED_ATS = new Set(['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'teamtailor', 'bamboohr', 'personio', 'workday', 'custom']);

function parseArgs(argv) {
  const out = { reset: false, dryRun: false, file: DEFAULT_SEED, force: false };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--reset')   out.reset = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--force')   out.force = true;
    else if (a === '--file')    { out.file = rest[++i]; }
    else if (a.startsWith('--file=')) out.file = a.slice('--file='.length);
    else console.warn(`ignoring unknown flag: ${a}`);
  }
  return out;
}

function loadSeed(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`seed file not found: ${filePath}`);
  const raw = fs.readFileSync(filePath, 'utf8');
  let json;
  try { json = JSON.parse(raw); } catch (e) { throw new Error(`invalid JSON in ${filePath}: ${e.message}`); }
  const list = Array.isArray(json) ? json : json.companies;
  if (!Array.isArray(list)) throw new Error(`seed file must be an array or { companies: [] }`);
  return list;
}

// Validate + coerce a seed row into the fields insertTrackedCompany expects.
function toDbRow(row, idx) {
  const errors = [];
  if (!row.name || typeof row.name !== 'string') errors.push('missing name');
  const careerUrl = row.careers || row.career_url;
  if (!careerUrl) errors.push('missing careers URL');
  const ats = String(row.ats || 'custom').toLowerCase();
  if (!SUPPORTED_ATS.has(ats)) errors.push(`unsupported ats: ${ats}`);
  if (errors.length) {
    return { error: `row ${idx} (${row.name || '(no name)'}): ${errors.join(', ')}` };
  }
  return {
    row: {
      name:       row.name.trim(),
      career_url: careerUrl.trim(),
      ats,
      stack:      row.category || '',   // repurposed as category slot
      dsa_level:  null,
      hq:         row.country || ''
    },
    dropped: {
      website:        row.website || '',
      remoteFriendly: row.remoteFriendly !== false,
      priority:       row.priority || '',
      verified:       row.verified === true
    }
  };
}

async function confirm(prompt) {
  if (!process.stdin.isTTY) return true;   // non-interactive (npm run) → assume yes
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => {
    rl.question(`${prompt} [y/N] `, (a) => { rl.close(); resolve(/^y(es)?$/i.test((a || '').trim())); });
  });
}

async function tableCount() {
  const r = await db.query('SELECT COUNT(*)::int AS c FROM tracked_companies');
  return r.rows[0].c;
}

(async () => {
  const opts = parseArgs(process.argv);
  console.log(`Seed file: ${opts.file}`);
  const seed = loadSeed(opts.file);

  // Validate all rows first — no DB writes until parse is clean.
  const rows = [];
  const invalid = [];
  const seenUrl = new Set();
  const seenName = new Set();
  for (let i = 0; i < seed.length; i++) {
    const r = toDbRow(seed[i], i);
    if (r.error) { invalid.push(r.error); continue; }
    // In-seed dedup — catches accidents in the seed file itself.
    if (seenUrl.has(r.row.career_url)) { invalid.push(`row ${i}: duplicate career_url in seed (${r.row.career_url})`); continue; }
    if (seenName.has(r.row.name.toLowerCase())) { invalid.push(`row ${i}: duplicate name in seed (${r.row.name})`); continue; }
    seenUrl.add(r.row.career_url);
    seenName.add(r.row.name.toLowerCase());
    rows.push(r);
  }

  console.log(`Parsed: ${rows.length} valid, ${invalid.length} invalid`);
  if (invalid.length) for (const e of invalid) console.log(`  - ${e}`);
  if (rows.length === 0) { console.log('nothing to seed'); process.exit(invalid.length ? 1 : 0); }

  if (opts.dryRun) {
    console.log('\n--dry-run — no DB writes. First 5 rows:');
    for (const r of rows.slice(0, 5)) {
      console.log(`  ${r.row.name.padEnd(28)} ${r.row.ats.padEnd(10)} ${r.row.career_url}`);
    }
    process.exit(0);
  }

  await db.init();

  if (opts.reset) {
    const before = await tableCount();
    const proceed = opts.force || await confirm(
      `--reset will DELETE all ${before} rows from tracked_companies (and cascade to manual_jobs). Continue?`
    );
    if (!proceed) { console.log('aborted'); await db.close(); process.exit(0); }
    await db.query('DELETE FROM tracked_companies');
    console.log(`Reset: cleared ${before} row(s).`);
  }

  // Insert. insertTrackedCompany uses ON CONFLICT (career_url) DO NOTHING —
  // so the additive mode (no --reset) is safe to re-run.
  let inserted = 0, skipped = 0, failed = 0;
  for (const r of rows) {
    try {
      const ok = await db.insertTrackedCompany(r.row);
      if (ok) inserted++; else skipped++;
    } catch (err) {
      failed++;
      console.error(`  insert failed for ${r.row.name}: ${err.message}`);
    }
  }

  const after = await tableCount();
  console.log('─────────────────────────────');
  console.log(`Inserted:  ${inserted}`);
  console.log(`Skipped:   ${skipped}  (career_url already in table)`);
  if (failed) console.log(`Failed:    ${failed}`);
  console.log(`Table now: ${after} row(s)`);

  const droppedFields = ['website', 'remoteFriendly', 'priority', 'verified'];
  console.log(`\nDropped seed fields (schema has no slot): ${droppedFields.join(', ')}`);
  console.log('   → keep them in the JSON for the record; run `npm run company:verify`');
  console.log('     against the config/companies.js layer for verification.');

  await db.close();
})().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
