#!/usr/bin/env node
/**
 * Verify each tracked_company's ATS slug by hitting the public ATS API
 * and deactivating rows that 404. Skips ats='custom' (no API to probe).
 *
 *   node src/scripts/verifyCompanySlugs.js
 *
 * Inconclusive responses (timeout, 5xx, transient network errors) are left
 * alone — only an explicit 404 trips the deactivation. We don't want a
 * flaky network round to mass-disable a working CSV import.
 */

require('dotenv').config();
const axios = require('axios');
const pLimit = require('p-limit');
const db = require('../db');
const { boardFromCareerUrl } = require('../utils/atsSlug');

const TIMEOUT_MS = 8_000;
const CONCURRENCY = 4;

function probeUrl(ats, slug) {
  switch (ats) {
    case 'greenhouse':
      return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`;
    case 'lever':
      return `https://api.lever.co/v0/postings/${slug}`;
    case 'ashby':
      return `https://api.ashbyhq.com/posting-api/job-board/${slug}`;
    case 'workable':
      return `https://apply.workable.com/api/v1/widget/accounts/${slug}/jobs`;
    case 'smartrecruiters':
      return `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=1`;
    default:
      return null;
  }
}

async function probe(url) {
  // GET with validateStatus:()=>true so 404 is a normal resolution, not a throw.
  // HEAD would be cheaper but several ATSes return 405 / inconsistent codes for
  // HEAD, which would muddy 404 detection.
  try {
    const res = await axios.get(url, {
      timeout: TIMEOUT_MS,
      validateStatus: () => true,
      maxRedirects: 3
    });
    return { status: res.status };
  } catch (err) {
    return { status: 0, error: err.code || err.message };
  }
}

async function main() {
  await db.init();

  const all = await db.getTrackedCompanies({ activeOnly: false });
  const targets = all.filter(c => c.ats && c.ats.toLowerCase() !== 'custom');

  console.log(`Verifying ${targets.length} companies (skipping ${all.length - targets.length} custom)…`);
  console.log('─────────────────────────────');

  let verified = 0;
  let deactivated = 0;
  let inconclusive = 0;
  let noSlug = 0;

  const limit = pLimit(CONCURRENCY);

  await Promise.all(targets.map(c => limit(async () => {
    const ats = c.ats.toLowerCase();
    const slug = boardFromCareerUrl(c.career_url, ats)?.slug;
    if (!slug) {
      console.log(`  SKIP (no slug):  ${c.name.padEnd(28)}  ${c.career_url}`);
      noSlug++;
      return;
    }

    const url = probeUrl(ats, slug);
    if (!url) {
      console.log(`  SKIP (unsupported ats=${ats}): ${c.name}`);
      noSlug++;
      return;
    }

    const { status, error } = await probe(url);

    if (status >= 200 && status < 300) {
      console.log(`  OK   (${status}): ${c.name.padEnd(28)}  ${ats}/${slug}`);
      verified++;
      // Re-activate if the row was previously turned off but the slug now resolves.
      if (!c.active) await db.setTrackedCompanyActive(c.id, true);
    } else if (status === 404) {
      console.log(`  404  → deactivating: ${c.name.padEnd(20)}  ${ats}/${slug}`);
      await db.setTrackedCompanyActive(c.id, false);
      deactivated++;
    } else {
      console.log(`  ??   (${status || 'err'}${error ? ' ' + error : ''}): ${c.name}  ${ats}/${slug}  — left alone`);
      inconclusive++;
    }
  })));

  console.log('─────────────────────────────');
  console.log(`Verified:     ${verified}`);
  console.log(`Deactivated:  ${deactivated}`);
  if (inconclusive) console.log(`Inconclusive: ${inconclusive}  (5xx / timeout / network — not deactivated)`);
  if (noSlug)       console.log(`No slug:      ${noSlug}        (ats=custom-domain or unparseable URL — not deactivated)`);

  await db.close();
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
