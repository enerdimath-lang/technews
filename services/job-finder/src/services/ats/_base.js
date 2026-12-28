/**
 * Shared plumbing for all ATS adapters.
 *
 *   Adapter contract (see e.g. greenhouse.js):
 *     module.exports = {
 *       key:       'greenhouse',        // matches company.ats
 *       displayName:'Greenhouse',
 *       fetch:     async (company) => ({ jobs: NormalizedJob[], notModified: boolean })
 *     }
 *
 *   NormalizedJob:
 *     { external_id, title, description, location, apply_link, posted_date, tags }
 *
 * The runner in ./index.js wraps each adapter with retry / timeout / logging.
 * The adapter itself only cares about "given a company, return jobs".
 */

const http = require('../../utils/httpClient');

/**
 * In-memory ETag / Last-Modified cache keyed by URL. Shared across adapters.
 * Survives per-process; cleared on restart. Acceptable given the scheduler
 * cycles the process periodically.
 */
const etagCache = new Map();

/**
 * Conditional GET. Returns { data, notModified }.
 * On 304 the caller should short-circuit — the DB already has those jobs.
 */
async function conditionalGet(url, config = {}) {
  const cached = etagCache.get(url);
  const headers = { ...(config.headers || {}) };
  if (cached?.etag)         headers['If-None-Match']     = cached.etag;
  if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified;

  const res = await http.get(url, {
    ...config,
    headers,
    validateStatus: s => s === 304 || (s >= 200 && s < 300)
  });

  if (res.status === 304) return { data: null, notModified: true };

  const etag = res.headers?.etag;
  const lastModified = res.headers?.['last-modified'];
  if (etag || lastModified) etagCache.set(url, { etag, lastModified });

  return { data: res.data, notModified: false };
}

function stripHtml(s = '') {
  return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

module.exports = {
  conditionalGet,
  stripHtml,
  etagCache
};
