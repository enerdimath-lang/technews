/**
 * Dynamic target-role store (Phase 3).
 *
 * Target roles used to be code-only: the 18 families hard-coded in
 * src/config/roleFamilies.js. This store lets roles be added, edited, disabled
 * and re-prioritised at runtime — the same overlay pattern the company
 * directory already uses (data/companies-overlay.json).
 *
 *   data/roles-overlay.json
 *   {
 *     roles:    [ Role, ... ],     // custom roles, and edits to built-ins
 *     disabled: [ "family-id" ]    // built-in families switched off
 *   }
 *
 *   Role = {
 *     id:       stable kebab-case key
 *     label:    display name
 *     priority: 'High' | 'Medium' | 'Low'
 *     patterns: [ "regex source", ... ]   // optional; derived from label if absent
 *     context:  '' | 'email' | 'messaging'
 *     enabled:  boolean
 *   }
 *
 * IMPORTANT — what this does NOT do:
 *   Adding a role widens the *allow-list of titles worth looking at*. It does
 *   not add a keyword-OR filter and it does not touch scoring. Every job still
 *   goes through the unchanged matcher and still has to clear 70. A role whose
 *   postings score badly simply produces nothing.
 */

const fs = require('fs');
const path = require('path');

const OVERLAY_PATH = process.env.ROLES_OVERLAY_PATH || path.join(__dirname, '..', '..', 'data', 'roles-overlay.json');

const PRIORITY_WEIGHTS = { High: 1.0, Medium: 0.85, Low: 0.7 };

const EMPTY = Object.freeze({ roles: [], disabled: [] });

let cache = null;
let cacheMtime = -1;

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Build a title regex from a role label.
 *
 * Deliberately strict: the whole phrase must appear in the title, in order,
 * with flexible whitespace/punctuation between words and word boundaries at the
 * ends. "Email Warmup Engineer" matches "Senior Email Warmup Engineer" but NOT
 * a job that merely mentions "email" — that distinction is the entire point of
 * a role allow-list.
 */
function patternFromLabel(label) {
  const words = String(label || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return null;
  return `\\b${words.join('[\\s\\-/]+')}\\b`;
}

function readOverlay() {
  try {
    const stat = fs.statSync(OVERLAY_PATH);
    if (cache && stat.mtimeMs === cacheMtime) return cache;
    const raw = JSON.parse(fs.readFileSync(OVERLAY_PATH, 'utf8'));
    cache = {
      roles:    Array.isArray(raw.roles)    ? raw.roles    : [],
      disabled: Array.isArray(raw.disabled) ? raw.disabled : []
    };
    cacheMtime = stat.mtimeMs;
    return cache;
  } catch {
    return EMPTY;
  }
}

function writeOverlay(overlay) {
  const dir = path.dirname(OVERLAY_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    roles:    Array.isArray(overlay.roles)    ? overlay.roles    : [],
    disabled: Array.isArray(overlay.disabled) ? overlay.disabled : [],
    meta:     { updatedAt: new Date().toISOString() }
  };
  fs.writeFileSync(OVERLAY_PATH, JSON.stringify(payload, null, 2) + '\n');
  cache = null;
  cacheMtime = -1;
  return payload;
}

/**
 * Compile one stored role into the runtime family shape roleFamilies.js uses:
 * { id, label, weight, patterns: [RegExp], context?: [RegExp] }.
 * Returns null for a role that can't produce a usable pattern.
 */
function compileRole(role, contextMap = {}) {
  const sources = (Array.isArray(role.patterns) && role.patterns.length)
    ? role.patterns
    : [patternFromLabel(role.label)].filter(Boolean);
  if (!sources.length) return null;

  const patterns = [];
  for (const src of sources) {
    try { patterns.push(new RegExp(src, 'i')); }
    catch { /* a bad hand-written regex is skipped, not fatal */ }
  }
  if (!patterns.length) return null;

  const family = {
    id: role.id || slugify(role.label),
    label: role.label,
    weight: typeof role.weight === 'number'
      ? Math.max(0, Math.min(1, role.weight))
      : (PRIORITY_WEIGHTS[role.priority] ?? PRIORITY_WEIGHTS.Medium),
    patterns
  };
  const ctx = contextMap[role.context];
  if (ctx) family.context = ctx;
  return family;
}

function listRoles() {
  return readOverlay().roles.slice();
}

function disabledIds() {
  return new Set(readOverlay().disabled.map(String));
}

function upsertRole(role) {
  const overlay = { ...readOverlay(), roles: readOverlay().roles.slice(), disabled: readOverlay().disabled.slice() };
  const id = role.id || slugify(role.label);
  const idx = overlay.roles.findIndex(r => (r.id || slugify(r.label)) === id);
  const entry = { ...(idx >= 0 ? overlay.roles[idx] : {}), ...role, id };
  if (idx >= 0) overlay.roles[idx] = entry;
  else overlay.roles.push(entry);
  writeOverlay(overlay);
  return entry;
}

function removeRole(id) {
  const cur = readOverlay();
  const overlay = { roles: cur.roles.slice(), disabled: cur.disabled.slice() };
  const before = overlay.roles.length;
  overlay.roles = overlay.roles.filter(r => (r.id || slugify(r.label)) !== id);
  if (overlay.roles.length < before) { writeOverlay(overlay); return { removed: true, origin: 'overlay' }; }
  // Built-in family — tombstone it so activeFamilies() drops it.
  if (!overlay.disabled.includes(id)) overlay.disabled.push(id);
  writeOverlay(overlay);
  return { removed: true, origin: 'builtin-disabled' };
}

function setBuiltinEnabled(id, enabled) {
  const cur = readOverlay();
  const overlay = { roles: cur.roles.slice(), disabled: cur.disabled.slice() };
  if (enabled) overlay.disabled = overlay.disabled.filter(d => d !== id);
  else if (!overlay.disabled.includes(id)) overlay.disabled.push(id);
  writeOverlay(overlay);
  return { id, enabled };
}

module.exports = {
  OVERLAY_PATH,
  PRIORITY_WEIGHTS,
  slugify,
  patternFromLabel,
  readOverlay,
  writeOverlay,
  compileRole,
  listRoles,
  disabledIds,
  upsertRole,
  removeRole,
  setBuiltinEnabled
};
