/**
 * Presentation-layer metadata loader for the Companies page.
 *
 * The `tracked_companies` DB table only has slots for
 *   { name, career_url, ats, stack (→ category), hq (→ country), active }
 * — the richer fields (verified, remoteFriendly, priority) are dropped at
 * seed time (see src/scripts/seedTrackedCompanies.js) because the phase
 * requirement is "keep the company schema unchanged".
 *
 * Rather than migrate the schema, we re-hydrate those three fields for the
 * UI from the canonical seed file. The seed maps 1:1 to the seeded DB rows,
 * keyed by career_url (the table's UNIQUE column), with a name fallback for
 * rows added later via the Company CLI.
 *
 * This is read-only, mtime-cached, and never mutates the DB.
 */

const fs = require('fs');
const path = require('path');

const SEED_PATH = path.join(__dirname, '..', '..', 'data', 'seeds', 'tracked-companies-email-infra.json');

// Empty metadata → the UI renders "Not Verified" / "Unknown" / no priority.
const EMPTY = Object.freeze({ verified: false, remoteFriendly: null, priority: '' });

let cache = null;
let cacheMtime = -1;

// Normalise a URL or name for matching: trim, lowercase, drop trailing slashes.
function norm(value) {
  return String(value || '').trim().toLowerCase().replace(/\/+$/, '');
}

function toMeta(row) {
  return {
    verified: row.verified === true,
    remoteFriendly: typeof row.remoteFriendly === 'boolean' ? row.remoteFriendly : null,
    priority: row.priority || ''
  };
}

// Build (and mtime-cache) two lookup maps: by career_url and by name.
function loadIndex() {
  try {
    const stat = fs.statSync(SEED_PATH);
    if (cache && stat.mtimeMs === cacheMtime) return cache;

    const json = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
    const list = Array.isArray(json) ? json : (Array.isArray(json.companies) ? json.companies : []);

    const byUrl = new Map();
    const byName = new Map();
    for (const row of list) {
      if (!row || typeof row !== 'object') continue;
      const meta = toMeta(row);
      const url = norm(row.careers || row.career_url);
      const name = norm(row.name);
      if (url) byUrl.set(url, meta);
      if (name) byName.set(name, meta);
    }

    cache = { byUrl, byName };
    cacheMtime = stat.mtimeMs;
    return cache;
  } catch {
    // Missing / unreadable seed → every company falls back to EMPTY.
    return { byUrl: new Map(), byName: new Map() };
  }
}

// Look up presentation metadata for a DB company row.
// Matches by career_url first (the table's unique key), then by name.
function getCompanyMeta(company = {}) {
  const { byUrl, byName } = loadIndex();
  return (
    byUrl.get(norm(company.career_url)) ||
    byName.get(norm(company.name)) ||
    EMPTY
  );
}

module.exports = { getCompanyMeta };
