/**
 * ATS auto-detection + careers-URL validation.
 *
 *   const { autoDetect, validateCareersUrl } = require('./autoDetect');
 *
 *   await autoDetect('Notion');
 *   // → { ats: 'ashby', slug: 'notion', jobs: 148, source: 'probe' }
 *
 *   await validateCareersUrl('https://boards.greenhouse.io/twilio');
 *   // → { ok: true, status: 200, detectedAts: 'greenhouse', detectedSlug: 'twilio' }
 *
 * Strategy
 * ────────
 *  1. Generate slug variants (noSpace / hyphen / underscore / de-suffixed).
 *  2. For each variant, probe every ATS in parallel. First variant that yields
 *     jobs wins; pick the ATS with the highest job count within that variant.
 *  3. Some ATSes (Workday, Personio) don't expose a stable public JSON board.
 *     Those are HEAD-checked instead — we only assert reachability, not a job
 *     count.
 *
 * NB: this never *guesses*. If probes all fail, autoDetect returns null and
 *     the caller must leave the entry unverified.
 */

const axios = require('axios');

const TIMEOUT = 10_000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA };

// ─────────────────────────────────────────────────────────────────────────────
// Per-ATS probes.
//
// Each probe returns { count: number, url: string, ok: boolean } or throws.
// `count` is jobs found; ATSes without a job-count API return 1 for "reachable".
// ─────────────────────────────────────────────────────────────────────────────
const PROBES = {
  greenhouse: async (slug) => {
    const url = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=false`;
    const r = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    return { count: (r.data?.jobs || []).length, url, ok: true };
  },
  lever: async (slug) => {
    const url = `https://api.lever.co/v0/postings/${slug}?mode=json`;
    const r = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    return { count: Array.isArray(r.data) ? r.data.length : 0, url, ok: true };
  },
  ashby: async (slug) => {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${slug}`;
    const r = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    return { count: (r.data?.jobs || []).length, url, ok: true };
  },
  workable: async (slug) => {
    const url = `https://apply.workable.com/api/v3/accounts/${slug}/jobs`;
    const r = await axios.post(url, { query: '', location: [] }, {
      timeout: TIMEOUT,
      headers: { ...HEADERS, 'Content-Type': 'application/json' }
    });
    return { count: (r.data?.results || []).length, url, ok: true };
  },
  smartrecruiters: async (slug) => {
    const url = `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=10`;
    const r = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    return { count: (r.data?.content || []).length, url, ok: true };
  },
  teamtailor: async (slug) => {
    // Public feed: <slug>.teamtailor.com/jobs.json
    const url = `https://${slug}.teamtailor.com/jobs.json`;
    const r = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    const jobs = r.data?.data || r.data?.jobs || [];
    return { count: Array.isArray(jobs) ? jobs.length : 0, url, ok: true };
  },
  personio: async (slug) => {
    // Personio careers pages: <slug>.jobs.personio.com. No stable JSON API —
    // we HEAD-check reachability and count = 1 to indicate "board exists".
    const url = `https://${slug}.jobs.personio.com/`;
    const r = await axios.head(url, {
      timeout: TIMEOUT,
      headers: HEADERS,
      maxRedirects: 3,
      validateStatus: s => s >= 200 && s < 400
    });
    return { count: 1, url, ok: r.status >= 200 && r.status < 400 };
  },
  bamboohr: async (slug) => {
    // Public JSON list: <slug>.bamboohr.com/jobs/embed2.php?json=1
    const url = `https://${slug}.bamboohr.com/jobs/embed2.php?json=1`;
    const r = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    const list = r.data?.result || r.data?.items || [];
    return { count: Array.isArray(list) ? list.length : 0, url, ok: true };
  },
  workday: async (_slug) => {
    // Workday tenants are per-company and require a discovery step we can't
    // do reliably from just a name. Skip in autoDetect; validate via careers
    // URL only.
    throw new Error('workday-not-autoprobed');
  }
};

const ATS_NAMES = Object.keys(PROBES).filter(a => a !== 'workday');

// ─────────────────────────────────────────────────────────────────────────────
// Slug variant generation.
// ─────────────────────────────────────────────────────────────────────────────
function slugVariants(name) {
  const lower    = name.toLowerCase().trim();
  const noSpace  = lower.replace(/[\s.&,()/]+/g, '');
  const hyphen   = lower.replace(/[\s.&,()/]+/g, '-').replace(/^-|-$/g, '');
  const underscr = lower.replace(/[\s.&,()/]+/g, '_').replace(/^_|_$/g, '');
  const variants = new Set([noSpace, hyphen, underscr]);
  for (const suffix of ['ai', 'inc', 'labs', 'io', 'hq', 'app']) {
    const re = new RegExp(`[-_]?${suffix}$`);
    if (noSpace.endsWith(suffix) && noSpace.length > suffix.length + 2) {
      variants.add(noSpace.replace(re, ''));
    }
  }
  // Strip parentheticals: "Twilio (SendGrid)" → variants also try "twilio"
  const primary = lower.split(/[(/]/)[0].trim();
  if (primary && primary !== lower) {
    variants.add(primary.replace(/[\s.&,]+/g, ''));
    variants.add(primary.replace(/[\s.&,]+/g, '-'));
  }
  return [...variants].filter(Boolean);
}

async function probeSafe(ats, slug) {
  try {
    const r = await PROBES[ats](slug);
    return { ats, slug, count: r.count, url: r.url, ok: r.ok && r.count > 0 };
  } catch (err) {
    return {
      ats, slug, count: 0, ok: false,
      error: err.response?.status || err.code || err.message
    };
  }
}

/**
 * autoDetect(name, opts) → { ats, slug, jobs, url, source: 'probe' } | null
 *
 * @param {string} name - company display name
 * @param {object} [opts]
 * @param {string[]} [opts.atsHint] - probe these ATSes first
 * @param {string[]} [opts.slugHint] - try these slugs first (before variants)
 */
async function autoDetect(name, opts = {}) {
  const slugs = [...(opts.slugHint || []), ...slugVariants(name)];
  const order = opts.atsHint
    ? [...opts.atsHint, ...ATS_NAMES.filter(a => !opts.atsHint.includes(a))]
    : ATS_NAMES;

  for (const slug of slugs) {
    const results = await Promise.all(order.map(ats => probeSafe(ats, slug)));
    const hits = results.filter(r => r.ok);
    if (hits.length > 0) {
      hits.sort((a, b) => b.count - a.count);
      const best = hits[0];
      return { ats: best.ats, slug: best.slug, jobs: best.count, url: best.url, source: 'probe' };
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Careers URL validation.
// ─────────────────────────────────────────────────────────────────────────────

// Signatures — { hostRegex, ats, slugFrom(url): string|null }
const URL_SIGNATURES = [
  { hostRegex: /(?:^|\.)greenhouse\.io$/i,  ats: 'greenhouse',
    slugFrom: (u) => (u.pathname.match(/\/([^/]+)(?:\/|$)/) || [])[1] || null },
  { hostRegex: /(?:^|\.)lever\.co$/i,       ats: 'lever',
    slugFrom: (u) => (u.pathname.match(/\/([^/]+)(?:\/|$)/) || [])[1] || null },
  { hostRegex: /(?:^|\.)ashbyhq\.com$/i,    ats: 'ashby',
    slugFrom: (u) => (u.pathname.match(/\/([^/]+)(?:\/|$)/) || [])[1] || null },
  { hostRegex: /(?:^|\.)smartrecruiters\.com$/i, ats: 'smartrecruiters',
    slugFrom: (u) => (u.pathname.match(/\/([^/]+)(?:\/|$)/) || [])[1] || null },
  { hostRegex: /(?:^|\.)workable\.com$/i,   ats: 'workable',
    slugFrom: (u) => (u.pathname.match(/\/([^/]+)(?:\/|$)/) || [])[1] || null },
  { hostRegex: /^([^.]+)\.teamtailor\.com$/i, ats: 'teamtailor',
    slugFrom: (u) => u.host.split('.teamtailor.com')[0] || null },
  { hostRegex: /^([^.]+)\.jobs\.personio\.com$/i, ats: 'personio',
    slugFrom: (u) => u.host.split('.jobs.personio.com')[0] || null },
  { hostRegex: /^([^.]+)\.bamboohr\.com$/i, ats: 'bamboohr',
    slugFrom: (u) => u.host.split('.bamboohr.com')[0] || null },
  { hostRegex: /(?:^|\.)myworkdayjobs\.com$/i, ats: 'workday',
    slugFrom: (u) => {
      // /en-US/<TenantExternal>/... — capture tenant slug
      const m = u.pathname.match(/^\/[^/]+\/([^/]+)/);
      return m ? m[1] : null;
    } }
];

function inferAtsFromUrl(u) {
  for (const sig of URL_SIGNATURES) {
    if (sig.hostRegex.test(u.host)) {
      return { ats: sig.ats, slug: sig.slugFrom(u) || null };
    }
  }
  return { ats: null, slug: null };
}

/**
 * validateCareersUrl(url) → { ok, status, url, detectedAts, detectedSlug, error? }
 *
 * HEAD-fetches the URL. Follows redirects up to 5. Returns the *final* URL so
 * companies that redirect from careers.example.com → boards.greenhouse.io/foo
 * are auto-classified.
 */
async function validateCareersUrl(rawUrl) {
  if (!rawUrl) return { ok: false, error: 'no url' };
  let u;
  try { u = new URL(rawUrl); }
  catch { return { ok: false, error: 'invalid url' }; }

  try {
    const r = await axios.head(rawUrl, {
      timeout: TIMEOUT,
      headers: HEADERS,
      maxRedirects: 5,
      validateStatus: s => s >= 200 && s < 500 // treat 4xx as reachable-but-broken
    });
    const finalUrl = new URL(r.request?.res?.responseUrl || rawUrl);
    const { ats, slug } = inferAtsFromUrl(finalUrl);
    return {
      ok: r.status >= 200 && r.status < 400,
      status: r.status,
      url: finalUrl.toString(),
      detectedAts: ats,
      detectedSlug: slug
    };
  } catch (err) {
    return {
      ok: false,
      status: err.response?.status || 0,
      url: rawUrl,
      error: err.code || err.message
    };
  }
}

module.exports = {
  autoDetect,
  validateCareersUrl,
  slugVariants,
  inferAtsFromUrl,
  PROBES
};

// CLI
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.log('Usage:');
    console.log('  node scripts/autoDetect.js "Company Name" ["Another"]');
    console.log('  node scripts/autoDetect.js --url https://boards.greenhouse.io/twilio');
    process.exit(1);
  }
  (async () => {
    if (args[0] === '--url') {
      const url = args[1];
      const r = await validateCareersUrl(url);
      console.log(JSON.stringify(r, null, 2));
      return;
    }
    for (const name of args) {
      const r = await autoDetect(name);
      if (r) console.log(`OK   ${name.padEnd(30)} -> ${r.ats}/${r.slug} (${r.jobs} jobs)`);
      else   console.log(`MISS ${name.padEnd(30)} -> no public ATS`);
    }
  })().catch(err => {
    console.error('Fatal:', err.message);
    process.exit(1);
  });
}
