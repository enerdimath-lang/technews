/**
 * Verify every company declared in src/config/companies.js against its live ATS
 * endpoint, cross-check any careers URL, and emit:
 *
 *   1. A markdown report to stdout (verified / ready-to-enable / broken).
 *   2. scripts/verified-companies.json — machine-readable diff of what the
 *      script would flip in src/config/companies.js (verified & disabled fields).
 *
 * The script NEVER writes back to companies.js automatically. You review the
 * JSON and copy the changes over. (--apply patches disabled=false + verified=true
 * for a hand-picked entry via `node scripts/verify-companies.js --company "Name"
 * --apply` — reserved for future automation.)
 *
 * Categories to include: default is all. Pass `--category=esp,marketingAutomation`
 * to narrow.
 *
 * Usage:
 *   node scripts/verify-companies.js
 *   node scripts/verify-companies.js --category=esp,coldEmail
 *   node scripts/verify-companies.js --only-unverified
 *   node scripts/verify-companies.js --company="HubSpot"
 */

const fs = require('fs');
const path = require('path');
const pLimit = require('p-limit');
const { autoDetect, validateCareersUrl, PROBES } = require('./autoDetect');
const companiesCfg = require('../src/config/companies');

const OUT = path.join(__dirname, 'verified-companies.json');
const CONCURRENCY = 4;
const limit = pLimit(CONCURRENCY);

// ─────────────────────────────────────────────────────────────────────────────
// CLI parsing (no external dep — a tiny arg splitter is enough here).
// ─────────────────────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const out = { categories: null, onlyUnverified: false, company: null, apply: false };
  for (const a of argv.slice(2)) {
    if (a === '--only-unverified') out.onlyUnverified = true;
    else if (a === '--apply')      out.apply = true;
    else if (a.startsWith('--category=')) out.categories = a.slice('--category='.length).split(',').map(s => s.trim()).filter(Boolean);
    else if (a.startsWith('--company='))  out.company = a.slice('--company='.length);
    else if (a === '--company') { /* value in next slot */ }
    else if (a.startsWith('--')) console.warn(`ignoring unknown flag: ${a}`);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Verify a single row.
//   • If it has ats+slug → probe that ATS only. If jobs > 0 → verified: true.
//   • If it has no ats/slug → run autoDetect on the name. If it finds one,
//     it's a candidate to enable + verify.
//   • Cross-check careers URL if present (reports mismatch when ATS differs).
// ─────────────────────────────────────────────────────────────────────────────
async function verifyRow(row) {
  const result = {
    name: row.name,
    category: row.category,
    priority: row.priority,
    country: row.country,
    ats: row.ats || null,
    slug: row.slug || null,
    careers: row.careers || null,
    website: row.website || null,
    beforeVerified: !!row.verified,
    beforeDisabled: !!row.disabled,
    verified: false,
    disabled: !!row.disabled,
    jobs: 0,
    detected: null,           // { ats, slug, jobs } if autoDetect fired
    careersCheck: null,       // { ok, status, detectedAts, detectedSlug }
    mismatch: null,           // careers URL detected a different ATS/slug
    notes: []
  };

  // ── 1. Probe declared ATS ──
  if (row.ats && row.slug && PROBES[row.ats]) {
    try {
      const r = await PROBES[row.ats](row.slug);
      result.jobs = r.count;
      if (r.count > 0) {
        result.verified = true;
        result.disabled = false;
        result.notes.push(`probe ok (${r.count} jobs)`);
      } else if (r.ok) {
        // Reachable but 0 jobs — the slug is right but the board is empty.
        result.verified = true;
        result.notes.push('probe ok (0 jobs — board empty right now)');
      }
    } catch (err) {
      result.notes.push(`probe failed: ${err.response?.status || err.code || err.message}`);
      result.disabled = true;
    }
  }

  // ── 2. autoDetect fallback — no declared slug, OR the declared probe failed ──
  if (!result.verified) {
    const det = await autoDetect(row.name);
    result.detected = det || null;
    if (det) {
      const declared = row.ats && row.slug ? `${row.ats}/${row.slug}` : null;
      const found    = `${det.ats}/${det.slug}`;
      if (declared && declared !== found) {
        result.notes.push(`autoDetected different slug: ${found} (${det.jobs} jobs) — declared ${declared} does not resolve`);
      } else {
        result.notes.push(`autoDetected → ${found} (${det.jobs} jobs)`);
      }
    } else if (!row.ats || !row.slug) {
      result.notes.push('autoDetect: no match');
    }
  }

  // ── 3. Careers URL cross-check ──
  if (row.careers) {
    const check = await validateCareersUrl(row.careers);
    result.careersCheck = check;
    if (check.ok && check.detectedAts && row.ats && check.detectedAts !== row.ats) {
      result.mismatch = { fromUrl: `${check.detectedAts}/${check.detectedSlug}`, declared: `${row.ats}/${row.slug}` };
      result.notes.push(`careers URL points at ${check.detectedAts}/${check.detectedSlug} but config says ${row.ats}/${row.slug}`);
    }
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────
(async () => {
  const opts = parseArgs(process.argv);

  const all = companiesCfg.getAllCompanies();
  let candidates = all;

  if (opts.company) {
    const n = opts.company.toLowerCase();
    candidates = all.filter(c => c.name.toLowerCase().includes(n));
    if (candidates.length === 0) {
      console.error(`No company matches "${opts.company}"`);
      process.exit(1);
    }
  }
  if (opts.categories && opts.categories.length) {
    // categories are camelCase keys from module.exports
    const wanted = new Set(opts.categories);
    const byCategoryKey = {};
    for (const key of Object.keys(companiesCfg)) {
      if (Array.isArray(companiesCfg[key])) byCategoryKey[key] = companiesCfg[key];
    }
    const included = [];
    for (const key of wanted) {
      if (byCategoryKey[key]) included.push(...byCategoryKey[key]);
      else console.warn(`unknown category key: ${key}`);
    }
    candidates = candidates.filter(c => included.includes(c));
  }
  if (opts.onlyUnverified) {
    candidates = candidates.filter(c => !c.verified);
  }

  console.log(`# Verifying ${candidates.length} companies (concurrency=${CONCURRENCY})\n`);
  const start = Date.now();

  const results = await Promise.all(candidates.map(c => limit(() => verifyRow(c))));

  // ── Buckets ──
  const verified   = results.filter(r => r.verified);
  const readyToEnable = results.filter(r => !r.verified && r.detected);
  const broken     = results.filter(r => !r.verified && !r.detected);
  const mismatches = results.filter(r => r.mismatch);

  // ── Markdown report ──
  console.log(`## Verified (${verified.length})\n`);
  console.log('| Company | Category | ATS/Slug | Jobs | Careers OK |');
  console.log('|---|---|---|---|---|');
  for (const r of verified.sort((a, b) => a.name.localeCompare(b.name))) {
    const careers = r.careersCheck?.ok ? 'yes' : (r.careersCheck ? 'no' : '—');
    console.log(`| ${r.name} | ${r.category} | ${r.ats}/${r.slug} | ${r.jobs} | ${careers} |`);
  }

  console.log(`\n## Ready to enable (${readyToEnable.length})\n`);
  console.log('These declared no ATS/slug but autoDetect found one.');
  console.log('Copy the ATS/slug into src/config/companies.js and re-run to flip verified=true.\n');
  console.log('| Company | Category | Detected ATS/Slug | Jobs |');
  console.log('|---|---|---|---|');
  for (const r of readyToEnable.sort((a, b) => a.name.localeCompare(b.name))) {
    console.log(`| ${r.name} | ${r.category} | ${r.detected.ats}/${r.detected.slug} | ${r.detected.jobs} |`);
  }

  if (mismatches.length) {
    console.log(`\n## Mismatches (${mismatches.length})\n`);
    console.log('Careers URL points at a different ATS than the declared config.\n');
    console.log('| Company | Declared | From careers URL |');
    console.log('|---|---|---|');
    for (const r of mismatches) {
      console.log(`| ${r.name} | ${r.mismatch.declared} | ${r.mismatch.fromUrl} |`);
    }
  }

  console.log(`\n## No public ATS (${broken.length})\n`);
  for (const r of broken.sort((a, b) => a.name.localeCompare(b.name))) {
    console.log(`- ${r.name} (${r.category})${r.notes.length ? ` — ${r.notes[r.notes.length - 1]}` : ''}`);
  }

  // ── JSON diff for machine consumption ──
  const patch = results.map(r => ({
    name: r.name,
    category: r.category,
    before: { verified: r.beforeVerified, disabled: r.beforeDisabled },
    after:  { verified: r.verified,       disabled: r.disabled },
    changed: r.beforeVerified !== r.verified || r.beforeDisabled !== r.disabled,
    detected: r.detected,
    mismatch: r.mismatch,
    notes: r.notes
  }));

  fs.writeFileSync(OUT, JSON.stringify({
    generatedAt: new Date().toISOString(),
    total: results.length,
    verified: verified.length,
    readyToEnable: readyToEnable.length,
    broken: broken.length,
    mismatches: mismatches.length,
    patch
  }, null, 2));

  console.log(`\nSaved diff → ${OUT}`);
  console.log(`Took ${Math.round((Date.now() - start) / 1000)}s`);

  if (opts.apply) {
    console.warn('\n--apply is not yet wired to a code-writer. Diff written to JSON only.');
  }
})().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
