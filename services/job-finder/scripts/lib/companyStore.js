/**
 * Overlay CRUD for the Company Management CLI.
 *
 * The overlay file lives at `data/companies-overlay.json` and has shape:
 *
 *   {
 *     companies: [ Company, ... ],
 *     deleted:   [ "Base Name", ... ]
 *   }
 *
 * `getAllCompanies()` in src/config/companies.js merges this on top of the
 * base config (see the comment there for the rules). This module is the ONLY
 * writer to the overlay file. It never touches the base config.
 */

const fs   = require('fs');
const path = require('path');
const companiesCfg = require('../../src/config/companies');

const DATA_DIR     = path.join(__dirname, '..', '..', 'data');
const OVERLAY_PATH = path.join(DATA_DIR, 'companies-overlay.json');

function normName(s) { return String(s || '').trim().toLowerCase(); }

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readOverlay() {
  try {
    return JSON.parse(fs.readFileSync(OVERLAY_PATH, 'utf8'));
  } catch {
    return { companies: [], deleted: [] };
  }
}

function writeOverlay(overlay) {
  ensureDir();
  const payload = {
    companies: Array.isArray(overlay.companies) ? overlay.companies : [],
    deleted:   Array.isArray(overlay.deleted)   ? overlay.deleted   : [],
    meta: { updatedAt: new Date().toISOString() }
  };
  fs.writeFileSync(OVERLAY_PATH, JSON.stringify(payload, null, 2) + '\n');
}

// Return the flat base config (no overlay). Used to detect "does this exist
// in base?" and to shadow-copy base entries into the overlay for disable/enable.
function baseCompanies() {
  const seen = new Set();
  const out = [];
  for (const key of Object.keys(companiesCfg)) {
    const bucket = companiesCfg[key];
    if (!Array.isArray(bucket)) continue;
    for (const c of bucket) {
      const dedup = c.ats && c.slug ? `${c.ats}:${c.slug}` : `name:${normName(c.name)}`;
      if (seen.has(dedup)) continue;
      seen.add(dedup);
      out.push({ ...c, _origin: 'base' });
    }
  }
  return out;
}

// Effective view: what getAllCompanies() would return, plus origin metadata.
function effectiveCompanies() {
  const overlay = readOverlay();
  const deletedSet = new Set((overlay.deleted || []).map(normName));
  const overlaidByName = new Map((overlay.companies || []).map(c => [normName(c.name), c]));

  const merged = [];
  const seenKey = new Set();

  for (const c of baseCompanies()) {
    const n = normName(c.name);
    if (deletedSet.has(n)) continue;
    if (overlaidByName.has(n)) continue;   // overlay wins — handled below
    const key = c.ats && c.slug ? `${c.ats}:${c.slug}` : `name:${n}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    merged.push(c);
  }
  for (const c of (overlay.companies || [])) {
    const n = normName(c.name);
    if (deletedSet.has(n)) continue;
    const key = c.ats && c.slug ? `${c.ats}:${c.slug}` : `name:${n}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    merged.push({ ...c, _origin: 'overlay' });
  }
  return merged;
}

// Case-insensitive lookup — first exact match, else best "includes" match.
function findByName(name) {
  const target = normName(name);
  const all = effectiveCompanies();
  const exact = all.find(c => normName(c.name) === target);
  if (exact) return exact;
  const fuzzy = all.filter(c => normName(c.name).includes(target));
  if (fuzzy.length === 1) return fuzzy[0];
  return null;   // ambiguous or missing
}

// Duplicate check — by (name | website | careers | ats+slug).
function findDuplicates(candidate) {
  const name    = normName(candidate.name);
  const website = normName(candidate.website);
  const careers = normName(candidate.careers);
  const key     = candidate.ats && candidate.slug ? `${candidate.ats}:${candidate.slug}` : '';
  const hits = [];
  for (const c of effectiveCompanies()) {
    if (name    && normName(c.name)    === name)    hits.push({ on: 'name',    entry: c });
    else if (website && normName(c.website) === website) hits.push({ on: 'website', entry: c });
    else if (careers && normName(c.careers) === careers) hits.push({ on: 'careers', entry: c });
    else if (key && c.ats && c.slug && `${c.ats}:${c.slug}` === key) hits.push({ on: 'ats+slug', entry: c });
  }
  return hits;
}

// Insert into the overlay. Returns the stored entry.
function insertOverlay(entry) {
  const overlay = readOverlay();
  overlay.companies = overlay.companies || [];
  overlay.companies.push(entry);
  // If we're re-inserting a name that was previously deleted, clear the tombstone.
  if (Array.isArray(overlay.deleted)) {
    overlay.deleted = overlay.deleted.filter(n => normName(n) !== normName(entry.name));
  }
  writeOverlay(overlay);
  return entry;
}

// Update an overlay entry in place (matched by name). If the entry currently
// lives in base only, this shadow-copies it into the overlay first.
function upsertOverlay(name, patch) {
  const overlay = readOverlay();
  overlay.companies = overlay.companies || [];
  const idx = overlay.companies.findIndex(c => normName(c.name) === normName(name));
  if (idx >= 0) {
    overlay.companies[idx] = { ...overlay.companies[idx], ...patch, name: overlay.companies[idx].name };
    writeOverlay(overlay);
    return overlay.companies[idx];
  }
  // Not in overlay — pull the base row and shadow into overlay with patch applied.
  const base = baseCompanies().find(c => normName(c.name) === normName(name));
  if (!base) return null;
  const { _origin, ...rest } = base;
  const merged = { ...rest, ...patch, name: rest.name };
  overlay.companies.push(merged);
  writeOverlay(overlay);
  return merged;
}

// Remove from overlay (either by dropping the overlay entry, or by adding a
// tombstone for a base entry). Returns { removed: true | 'not-found', origin }.
function removeFromOverlay(name) {
  const overlay = readOverlay();
  const target = normName(name);

  const before = (overlay.companies || []).length;
  overlay.companies = (overlay.companies || []).filter(c => normName(c.name) !== target);
  if (overlay.companies.length < before) {
    writeOverlay(overlay);
    return { removed: true, origin: 'overlay' };
  }

  // Not in overlay — is it in base?
  const inBase = baseCompanies().some(c => normName(c.name) === target);
  if (inBase) {
    overlay.deleted = overlay.deleted || [];
    if (!overlay.deleted.some(n => normName(n) === target)) overlay.deleted.push(name);
    writeOverlay(overlay);
    return { removed: true, origin: 'base-tombstoned' };
  }
  return { removed: 'not-found' };
}

module.exports = {
  OVERLAY_PATH,
  readOverlay,
  writeOverlay,
  baseCompanies,
  effectiveCompanies,
  findByName,
  findDuplicates,
  insertOverlay,
  upsertOverlay,
  removeFromOverlay,
  normName
};
