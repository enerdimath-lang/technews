/**
 * Target Roles API (Phase 3).
 *
 * Manages the role allow-list at runtime. Built-in families live in
 * src/config/roleFamilies.js; user changes live in data/roles-overlay.json via
 * src/config/roleStore.js. Both the discovery filter (utils/filter.js) and the
 * matcher (utils/matcher.js) read the merged view through activeFamilies(), so
 * nothing else needs to change when a role is added.
 *
 * Adding a role does NOT lower the bar: the unchanged matcher and the 70%
 * threshold still decide what surfaces.
 */

const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');
const store = require('../config/roleStore');
const profile = require('../config/profile');
const { ROLE_FAMILIES, BACKEND_ROLE_FAMILIES, FDE_ROLE_FAMILIES, EXTENDED_ROLE_FAMILIES, activeFamilies } = require('../config/roleFamilies');

const PRIORITIES = ['High', 'Medium', 'Low'];
const CONTEXTS = ['', 'email', 'messaging'];

function priorityFromWeight(w) {
  if (w >= 0.95) return 'High';
  if (w >= 0.8) return 'Medium';
  return 'Low';
}

// Merge built-ins + overlay into one list the UI can render.
function listAll() {
  const overlayById = new Map(store.listRoles().map(r => [r.id || store.slugify(r.label), r]));
  const off = store.disabledIds();
  const active = new Set(profile.active.flatMap(p => activeFamilies({ profile: p.id })).map(f => f.id));
  const builtins = [...(profile.byId('email-infrastructure') ? ROLE_FAMILIES : []), ...(profile.byId('backend-automation') ? BACKEND_ROLE_FAMILIES : []), ...(profile.byId('fde-ai') ? FDE_ROLE_FAMILIES : [])];
  const out = [];

  for (const f of builtins) {
    const ov = overlayById.get(f.id);
    out.push({
      id: f.id,
      label: ov?.label || f.label,
      priority: ov?.priority || priorityFromWeight(f.weight),
      weight: ov?.weight ?? f.weight,
      patterns: (ov?.patterns) || f.patterns.map(p => p.source),
      context: ov?.context || (f.context ? (f.context === undefined ? '' : 'custom') : ''),
      enabled: !off.has(f.id) && ov?.enabled !== false,
      origin: ov ? 'builtin-edited' : 'builtin',
      inUse: active.has(f.id)
    });
  }

  const builtinIds = new Set([...ROLE_FAMILIES, ...BACKEND_ROLE_FAMILIES, ...FDE_ROLE_FAMILIES].map(f => f.id));
  for (const [id, r] of overlayById) {
    if (builtinIds.has(id)) continue;
    out.push({
      id,
      label: r.label,
      priority: r.priority || priorityFromWeight(r.weight ?? 0.85),
      weight: r.weight ?? (store.PRIORITY_WEIGHTS[r.priority] ?? 0.85),
      patterns: (r.patterns && r.patterns.length) ? r.patterns : [store.patternFromLabel(r.label)].filter(Boolean),
      context: r.context || '',
      enabled: r.enabled !== false,
      origin: 'custom',
      inUse: active.has(id)
    });
  }

  const order = { High: 0, Medium: 1, Low: 2 };
  out.sort((a, b) => (order[a.priority] ?? 3) - (order[b.priority] ?? 3) || a.label.localeCompare(b.label));
  return out;
}

function readBody(body = {}, { partial = false } = {}) {
  const errors = [];
  const patch = {};

  if (body.label !== undefined || !partial) {
    const label = String(body.label || '').trim();
    if (!label) errors.push('label is required');
    else patch.label = label;
  }
  if (body.priority !== undefined) {
    const p = String(body.priority || '').trim();
    if (!PRIORITIES.includes(p)) errors.push(`priority must be one of ${PRIORITIES.join(', ')}`);
    else patch.priority = p;
  }
  if (body.context !== undefined) {
    const c = String(body.context || '').trim();
    if (!CONTEXTS.includes(c)) errors.push(`context must be one of ${CONTEXTS.filter(Boolean).join(', ')} (or blank)`);
    else patch.context = c;
  }
  if (body.enabled !== undefined) patch.enabled = body.enabled === true || body.enabled === 'true';
  if (body.patterns !== undefined) {
    const list = Array.isArray(body.patterns) ? body.patterns : String(body.patterns || '').split('\n');
    const cleaned = list.map(s => String(s).trim()).filter(Boolean);
    for (const src of cleaned) {
      try { new RegExp(src, 'i'); } catch { errors.push(`invalid pattern: ${src}`); }
    }
    patch.patterns = cleaned;
  }
  return { patch, errors };
}

// GET /api/roles
router.get('/', (_req, res) => {
  try {
    const roles = listAll();
    res.json({
      success: true,
      count: roles.length,
      activeCount: roles.filter(r => r.enabled).length,
      facets: { priorities: PRIORITIES, contexts: CONTEXTS },
      extendedFamilies: EXTENDED_ROLE_FAMILIES.map(f => ({ id: f.id, label: f.label })),
      roles
    });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/roles failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/roles — add a target role.
router.post('/', (req, res) => {
  try {
    const { patch, errors } = readBody(req.body, { partial: false });
    if (errors.length) return res.status(400).json({ success: false, error: errors.join('; ') });

    const id = store.slugify(patch.label);
    if (listAll().some(r => r.id === id)) {
      return res.status(409).json({ success: false, error: `role "${patch.label}" already exists` });
    }
    // No explicit patterns → derive a strict whole-phrase title regex from the
    // label. This is what keeps "add a role" from meaning "match one keyword".
    if (!patch.patterns || !patch.patterns.length) {
      const derived = store.patternFromLabel(patch.label);
      if (!derived) return res.status(400).json({ success: false, error: 'could not derive a title pattern from that label' });
      patch.patterns = [derived];
    }
    const saved = store.upsertRole({
      id, label: patch.label,
      priority: patch.priority || 'Medium',
      patterns: patch.patterns,
      context: patch.context || '',
      enabled: patch.enabled !== false
    });
    logger.info({ role: saved.label, id: saved.id }, 'target role added');
    res.status(201).json({ success: true, role: listAll().find(r => r.id === saved.id) });
  } catch (err) {
    logger.error({ err: err.message }, 'POST /api/roles failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/roles/:id — edit (works for built-ins too; the edit is stored in the
// overlay and shadows the built-in, leaving roleFamilies.js untouched).
router.put('/:id', (req, res) => {
  try {
    const current = listAll().find(r => r.id === req.params.id);
    if (!current) return res.status(404).json({ success: false, error: 'role not found' });

    const { patch, errors } = readBody(req.body, { partial: true });
    if (errors.length) return res.status(400).json({ success: false, error: errors.join('; ') });

    store.upsertRole({
      id: current.id,
      label: patch.label || current.label,
      priority: patch.priority || current.priority,
      patterns: patch.patterns && patch.patterns.length ? patch.patterns : current.patterns,
      context: patch.context !== undefined ? patch.context : current.context,
      enabled: patch.enabled !== undefined ? patch.enabled : current.enabled
    });
    // Editing re-enables a previously tombstoned built-in unless told otherwise.
    if (patch.enabled !== false) store.setBuiltinEnabled(current.id, true);
    res.json({ success: true, role: listAll().find(r => r.id === current.id) });
  } catch (err) {
    logger.error({ err: err.message }, 'PUT /api/roles/:id failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/roles/:id/enabled — { enabled: boolean }
router.patch('/:id/enabled', (req, res) => {
  try {
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ success: false, error: 'body.enabled must be boolean' });
    }
    const current = listAll().find(r => r.id === req.params.id);
    if (!current) return res.status(404).json({ success: false, error: 'role not found' });

    if (current.origin === 'custom') store.upsertRole({ id: current.id, label: current.label, enabled: req.body.enabled });
    else store.setBuiltinEnabled(current.id, req.body.enabled);

    res.json({ success: true, role: listAll().find(r => r.id === current.id) });
  } catch (err) {
    logger.error({ err: err.message }, 'PATCH /api/roles/:id/enabled failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/roles/:id — custom roles are removed; built-ins are disabled
// (never deleted, so the shipped allow-list can always be restored).
router.delete('/:id', (req, res) => {
  try {
    const current = listAll().find(r => r.id === req.params.id);
    if (!current) return res.status(404).json({ success: false, error: 'role not found' });
    const result = store.removeRole(current.id);
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error({ err: err.message }, 'DELETE /api/roles/:id failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/roles/preview — dry-run a label/pattern against sample titles so the
// user can see what a new role would match before saving it.
router.post('/preview', (req, res) => {
  try {
    const label = String(req.body?.label || '').trim();
    const titles = Array.isArray(req.body?.titles) ? req.body.titles : [];
    const sources = (Array.isArray(req.body?.patterns) && req.body.patterns.length)
      ? req.body.patterns
      : [store.patternFromLabel(label)].filter(Boolean);
    if (!sources.length) return res.status(400).json({ success: false, error: 'label or patterns required' });

    const regexes = [];
    for (const s of sources) {
      try { regexes.push(new RegExp(s, 'i')); }
      catch { return res.status(400).json({ success: false, error: `invalid pattern: ${s}` }); }
    }
    res.json({
      success: true,
      patterns: sources,
      matches: titles.filter(t => regexes.some(r => r.test(String(t))))
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
