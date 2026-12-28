/**
 * One-off company discovery tool.
 *
 *   node scripts/discoverCompany.js "Klaviyo"
 *   node scripts/discoverCompany.js "Klaviyo" --category=marketingAutomation --priority=Medium
 *   node scripts/discoverCompany.js --url https://boards.greenhouse.io/klaviyo
 *
 * What it does
 * ────────────
 *   1. If --url given: validates it, extracts ATS + slug.
 *   2. Otherwise, tries common careers-URL patterns (careers.<slug>.com,
 *      <slug>.com/careers, jobs.<slug>.com, boards.greenhouse.io/<slug>, …)
 *      until it finds one that resolves to a known ATS.
 *   3. Runs autoDetect(name) as a fallback / cross-check.
 *   4. Prints a ready-to-paste config entry for src/config/companies.js.
 *
 * What it does NOT do
 * ───────────────────
 *   • It never writes to companies.js. This is deliberate — every entry must
 *     be human-reviewed before it lands in source control. If autoDetect
 *     finds nothing, the tool prints "no ATS found" and exits — it never
 *     guesses a slug.
 *   • It never marks the entry `verified: true`. Verification only happens
 *     via `scripts/verify-companies.js` after the entry is in config.
 */

const axios = require('axios');
const { autoDetect, validateCareersUrl, inferAtsFromUrl, slugVariants } = require('./autoDetect');

const TIMEOUT = 8000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

const CAREERS_PATTERNS = [
  // Root careers pages
  (slug) => `https://${slug}.com/careers`,
  (slug) => `https://${slug}.com/careers/`,
  (slug) => `https://www.${slug}.com/careers`,
  (slug) => `https://careers.${slug}.com`,
  (slug) => `https://jobs.${slug}.com`,
  (slug) => `https://${slug}.io/careers`,
  (slug) => `https://${slug}.ai/careers`,
  // Public ATS boards
  (slug) => `https://boards.greenhouse.io/${slug}`,
  (slug) => `https://jobs.lever.co/${slug}`,
  (slug) => `https://jobs.ashbyhq.com/${slug}`,
  (slug) => `https://jobs.smartrecruiters.com/${slug}`,
  (slug) => `https://apply.workable.com/${slug}/`,
  (slug) => `https://${slug}.teamtailor.com`,
  (slug) => `https://${slug}.jobs.personio.com`,
  (slug) => `https://${slug}.bamboohr.com/careers`
];

function parseArgs(argv) {
  const out = { name: null, url: null, category: '', priority: '', country: '' };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--url')            out.url = rest[++i];
    else if (a.startsWith('--url='))       out.url = a.slice('--url='.length);
    else if (a.startsWith('--category='))  out.category = a.slice('--category='.length);
    else if (a.startsWith('--priority='))  out.priority = a.slice('--priority='.length);
    else if (a.startsWith('--country='))   out.country = a.slice('--country='.length);
    else if (!a.startsWith('--') && !out.name) out.name = a;
    else if (a.startsWith('--')) console.warn(`ignoring unknown flag: ${a}`);
    else if (out.name) out.name += ` ${a}`;
  }
  return out;
}

async function headOk(url) {
  try {
    const r = await axios.head(url, {
      timeout: TIMEOUT,
      headers: { 'User-Agent': UA },
      maxRedirects: 5,
      validateStatus: s => s >= 200 && s < 400
    });
    return { ok: true, status: r.status, url: r.request?.res?.responseUrl || url };
  } catch (err) {
    // Some careers pages block HEAD but allow GET
    if (err.response?.status === 405) {
      try {
        const r = await axios.get(url, {
          timeout: TIMEOUT,
          headers: { 'User-Agent': UA },
          maxRedirects: 5,
          validateStatus: s => s >= 200 && s < 400,
          responseType: 'stream'
        });
        r.data.destroy?.();
        return { ok: true, status: r.status, url: r.request?.res?.responseUrl || url };
      } catch (_) { /* fall through */ }
    }
    return { ok: false, status: err.response?.status || 0, url, error: err.code || err.message };
  }
}

async function locateCareersPage(name) {
  const variants = slugVariants(name);
  const attempts = [];
  for (const slug of variants) {
    for (const build of CAREERS_PATTERNS) {
      const url = build(slug);
      const r = await headOk(url);
      attempts.push({ url, status: r.status });
      if (r.ok) {
        let finalUrl;
        try { finalUrl = new URL(r.url); } catch { finalUrl = null; }
        const inferred = finalUrl ? inferAtsFromUrl(finalUrl) : { ats: null, slug: null };
        return { candidateUrl: url, resolvedUrl: r.url, inferred, attempts };
      }
    }
  }
  return { candidateUrl: null, resolvedUrl: null, inferred: { ats: null, slug: null }, attempts };
}

function formatEntry(name, opts, findings) {
  const q = (v) => v ? `'${String(v).replace(/'/g, "\\'")}'` : "''";
  const category = opts.category || '<TODO-category-key>';
  const priority = opts.priority || (findings.jobs ? 'High' : 'Medium');
  const country  = opts.country || '';
  const website  = findings.website || '';
  const careers  = findings.careersUrl || '';
  const ats      = findings.ats || '';
  const slug     = findings.slug || '';

  const block = [
    `  {`,
    `    name: ${q(name)},`,
    `    website: ${q(website)},`,
    `    careers: ${q(careers)},`,
    `    ats: ${q(ats)},`,
    `    slug: ${q(slug)},`,
    `    country: ${q(country)},`,
    `    remoteFriendly: true,`,
    `    priority: ${q(priority)}`,
    `  }`
  ].join('\n');

  return { category, priority, block };
}

(async () => {
  const opts = parseArgs(process.argv);
  if (!opts.name && !opts.url) {
    console.log('Usage:');
    console.log('  node scripts/discoverCompany.js "Company Name"');
    console.log('  node scripts/discoverCompany.js "Company Name" --category=esp --priority=High --country=US');
    console.log('  node scripts/discoverCompany.js --url https://boards.greenhouse.io/twilio');
    process.exit(1);
  }

  const findings = { ats: '', slug: '', careersUrl: '', website: '', jobs: 0 };

  // ── URL mode ──
  if (opts.url) {
    const r = await validateCareersUrl(opts.url);
    if (!r.ok) {
      console.error(`Careers URL unreachable (${r.status || r.error}): ${opts.url}`);
      process.exit(2);
    }
    findings.careersUrl = r.url;
    findings.ats = r.detectedAts || '';
    findings.slug = r.detectedSlug || '';

    if (!findings.ats) {
      console.error(`Careers URL reachable but ATS could not be inferred from ${r.url}`);
      console.error(`Please add this company manually — never guess a slug.`);
      process.exit(3);
    }
    const name = opts.name || findings.slug || 'Company';
    const out = formatEntry(name, opts, findings);
    console.log(`\nDiscovered ${name} — paste into src/config/companies.js under \`${out.category}\`:\n`);
    console.log(out.block);
    return;
  }

  // ── Name mode ──
  console.log(`Discovering "${opts.name}"…`);

  // Step 1: try careers URL patterns — advisory only. Even if a candidate
  // resolves, we won't accept its ATS/slug until autoDetect confirms real jobs.
  // (Many ATSes serve a generic "unknown company" page for any slug they don't
  // know, so a 2xx here doesn't prove the company exists.)
  const located = await locateCareersPage(opts.name);
  if (located.resolvedUrl) {
    findings.careersUrl = located.resolvedUrl;
    if (located.inferred.ats) {
      console.log(`Careers page resolved: ${located.resolvedUrl} → looks like ${located.inferred.ats}/${located.inferred.slug || '?'} (unverified)`);
    } else {
      console.log(`Careers page resolved: ${located.resolvedUrl} (not an ATS host)`);
    }
  } else {
    console.log(`No careers page located via common URL patterns (${located.attempts.length} probed).`);
  }

  // Step 2: probe public ATS APIs — this is the only source we trust for
  // ats/slug. locateCareersPage may have set findings.careersUrl already.
  const detected = await autoDetect(opts.name);
  if (detected) {
    console.log(`autoDetect: ${detected.ats}/${detected.slug} (${detected.jobs} jobs)`);
    findings.ats  = detected.ats;
    findings.slug = detected.slug;
    findings.jobs = detected.jobs;
    // Prefer the probed URL as the careers link when we don't already have one.
    if (!findings.careersUrl && detected.url) findings.careersUrl = detected.url;
  } else {
    console.log('autoDetect: no public ATS matched.');
  }

  // Step 3: pick a reasonable website URL — first non-ATS variant of the slug
  const variants = slugVariants(opts.name);
  if (variants[0]) {
    const wwwCandidates = [`https://${variants[0]}.com`, `https://${variants[0]}.io`, `https://${variants[0]}.ai`];
    for (const url of wwwCandidates) {
      const r = await headOk(url);
      if (r.ok) { findings.website = url; break; }
    }
  }

  if (!findings.ats) {
    console.log(`\nNo verified ATS found for "${opts.name}".`);
    console.log(`Do NOT add this company to config with a guessed slug.`);
    console.log(`Verify manually (find their careers page → look at the URL host)`);
    console.log(`and re-run:  node scripts/discoverCompany.js --url <careers-url>`);
    process.exit(4);
  }

  const out = formatEntry(opts.name, opts, findings);
  console.log(`\nDiscovered "${opts.name}" — paste into src/config/companies.js under \`${out.category}\`:`);
  console.log(`(priority=${out.priority} guessed; adjust if needed)\n`);
  console.log(out.block);
  console.log(`\nAfter pasting, run:  node scripts/verify-companies.js --company="${opts.name}"`);
  console.log(`to flip verified=true.`);
})().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
