const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const { getCompanyMeta } = require('../config/companyMeta');
const { getCompanyStats } = require('../config/companies');

// Company *directory* store — the same overlay the Company CLI writes and that
// getAllCompanies() → companyPortals → the ATS runner reads. Reusing it (rather
// than adding a second store) is what makes a company added from the UI show up
// in ATS discovery on the next fetch with no code change and no restart:
// getAllCompanies() is mtime-cached against this file.
const {
  effectiveCompanies, findByName, findDuplicates,
  insertOverlay, upsertOverlay, removeFromOverlay, normName
} = require('../../scripts/lib/companyStore');
const { autoDetect, validateCareersUrl } = require('../../scripts/autoDetect');
const { SUPPORTED_ATS } = require('../services/ats');

const PRIORITIES = ['High', 'Medium', 'Low'];

// Shape one directory row for the UI. `enabled` is the inverse of the store's
// `disabled` flag — the UI speaks in "Enabled", the store in "disabled".
function presentDirectory(c) {
  const runnable = !!(c.ats && c.slug && SUPPORTED_ATS.includes(String(c.ats).toLowerCase()));
  return {
    name:           c.name || '',
    category:       c.category || '',
    priority:       c.priority || '',
    country:        c.country || '',
    remoteFriendly: c.remoteFriendly !== false,
    ats:            c.ats || '',
    slug:           c.slug || '',
    careers:        c.careers || '',
    website:        c.website || '',
    verified:       c.verified === true,
    enabled:        c.disabled !== true,
    origin:         c._origin || 'base',
    crawlable:      runnable && c.disabled !== true
  };
}

// Accept only the fields the directory owns; ignore anything else a client sends.
// Returns { patch, errors }.
function readCompanyBody(body = {}, { partial = false } = {}) {
  const errors = [];
  const patch = {};

  if (body.name !== undefined || !partial) {
    const name = String(body.name || '').trim();
    if (!name) errors.push('name is required');
    else patch.name = name;
  }
  if (body.category !== undefined) patch.category = String(body.category || '').trim();
  if (body.priority !== undefined) {
    const p = String(body.priority || '').trim();
    if (p && !PRIORITIES.includes(p)) errors.push(`priority must be one of ${PRIORITIES.join(', ')}`);
    else patch.priority = p || 'Medium';
  }
  if (body.country !== undefined) patch.country = String(body.country || '').trim().toUpperCase();
  if (body.remoteFriendly !== undefined) patch.remoteFriendly = body.remoteFriendly !== false && body.remoteFriendly !== 'false';
  if (body.ats !== undefined) {
    const ats = String(body.ats || '').trim().toLowerCase();
    // '' means "custom / no ATS API" — allowed, it just isn't crawlable.
    if (ats && !SUPPORTED_ATS.includes(ats) && ats !== 'custom') {
      errors.push(`ats must be one of ${SUPPORTED_ATS.join(', ')} (or blank)`);
    } else {
      patch.ats = ats;
    }
  }
  if (body.slug !== undefined) patch.slug = String(body.slug || '').trim();
  if (body.careers !== undefined) patch.careers = String(body.careers || '').trim();
  if (body.website !== undefined) patch.website = String(body.website || '').trim();
  // These become links in the UI, so only web addresses are allowed.
  for (const k of ['careers', 'website']) {
    if (patch[k] && !/^https?:\/\//i.test(patch[k])) errors.push(`${k} must start with http:// or https://`);
  }
  // `verified` is never taken on trust from a create/edit form — it is set only
  // by the verify endpoint, which actually probes the board. This is what
  // "preserve manually verified companies" and "do not guess ATS" require.
  if (body.enabled !== undefined) patch.disabled = !(body.enabled === true || body.enabled === 'true');

  if (patch.priority) patch.tier = patch.priority === 'High' ? 1 : patch.priority === 'Medium' ? 2 : 3;
  return { patch, errors };
}

// Words that carry no brand identity, so an overlap on them means nothing.
const ALIAS_STOPWORDS = new Set([
  'inc', 'llc', 'ltd', 'limited', 'corp', 'the', 'group', 'labs', 'lab',
  'technologies', 'technology', 'tech', 'software', 'solutions', 'systems',
  'io', 'ai', 'app', 'cloud', 'global', 'digital', 'media', 'cdp'
]);

// Brand tokens in a company name, including anything in parentheses:
// "Sinch (Mailgun, Mailjet)" → { sinch, mailgun, mailjet }
function brandTokens(name) {
  return new Set(
    String(name || '')
      .toLowerCase()
      .split(/[^a-z0-9.]+/)
      .map(t => t.replace(/\./g, ''))
      .filter(t => t.length > 2 && !ALIAS_STOPWORDS.has(t))
  );
}

// Existing companies that share a brand token with `name`.
function findAliasCandidates(name) {
  const mine = brandTokens(name);
  if (!mine.size) return [];
  const out = [];
  for (const entry of effectiveCompanies()) {
    if (normName(entry.name) === normName(name)) continue;
    for (const t of brandTokens(entry.name)) {
      if (mine.has(t)) { out.push({ name: entry.name, shared: t, entry }); break; }
    }
  }
  return out;
}

// GET /api/companies/directory — the crawlable company directory (base+overlay),
// with server-side search / filter. Query: search, category, priority, ats,
// verified=true|false, enabled=true|false, crawlable=true.
router.get('/directory', (req, res) => {
  try {
    const { search, category, priority, ats, verified, enabled, crawlable } = req.query;
    const q = String(search || '').trim().toLowerCase();

    let rows = effectiveCompanies().map(presentDirectory);

    if (q)        rows = rows.filter(c => `${c.name} ${c.category} ${c.slug} ${c.careers}`.toLowerCase().includes(q));
    if (category) rows = rows.filter(c => c.category === category);
    if (priority) rows = rows.filter(c => c.priority === priority);
    if (ats)      rows = rows.filter(c => (c.ats || '') === ats);
    if (verified === 'true')  rows = rows.filter(c => c.verified);
    if (verified === 'false') rows = rows.filter(c => !c.verified);
    if (enabled === 'true')   rows = rows.filter(c => c.enabled);
    if (enabled === 'false')  rows = rows.filter(c => !c.enabled);
    if (crawlable === 'true') rows = rows.filter(c => c.crawlable);

    rows.sort((a, b) => a.name.localeCompare(b.name));

    const all = effectiveCompanies().map(presentDirectory);
    res.json({
      success: true,
      count: rows.length,
      totals: {
        total:     all.length,
        verified:  all.filter(c => c.verified).length,
        enabled:   all.filter(c => c.enabled).length,
        crawlable: all.filter(c => c.crawlable).length
      },
      facets: {
        categories: [...new Set(all.map(c => c.category).filter(Boolean))].sort(),
        atsOptions: SUPPORTED_ATS,
        priorities: PRIORITIES
      },
      companies: rows
    });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/companies/directory failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/companies/directory — add a company. Body: the fields above.
// `?verify=1` probes the declared / detected ATS before saving.
router.post('/directory', async (req, res) => {
  try {
    const { patch, errors } = readCompanyBody(req.body, { partial: false });
    if (errors.length) return res.status(400).json({ success: false, error: errors.join('; ') });

    // Duplicate guard — by name / website / careers / ats+slug.
    const dupes = findDuplicates(patch);
    if (dupes.length) {
      return res.status(409).json({
        success: false,
        error: `duplicate company — matches "${dupes[0].entry.name}" on ${dupes[0].on}`,
        duplicate: presentDirectory(dupes[0].entry)
      });
    }

    // Alias guard. The exact-match check above misses parent/brand renames —
    // "Mailgun (Sinch)" and "Sinch (Mailgun, Mailjet)" are one employer with one
    // careers board. Compare brand tokens and flag an overlap. This is a warning
    // rather than a hard block (two real companies can share a word), so it can
    // be overridden with ?allowSimilar=1.
    if (req.query.allowSimilar !== '1') {
      const similar = findAliasCandidates(patch.name);
      if (similar.length) {
        return res.status(409).json({
          success: false,
          error: `"${patch.name}" looks like an alias of "${similar[0].name}" (shared brand: ${similar[0].shared}). `
            + 'Add ?allowSimilar=1 if they really are different companies.',
          similar: similar.map(s => ({ ...presentDirectory(s.entry), shared: s.shared }))
        });
      }
    }

    const entry = {
      name: patch.name,
      category: patch.category || '',
      website: patch.website || '',
      careers: patch.careers || '',
      ats: patch.ats || '',
      slug: patch.slug || '',
      country: patch.country || '',
      remoteFriendly: patch.remoteFriendly !== false,
      priority: patch.priority || 'Medium',
      tier: patch.tier || 2,
      verified: false,
      disabled: patch.disabled === true
    };

    // Optional verification at create time. Never invents a slug: autoDetect
    // probes live ATS endpoints and we only keep what actually answered.
    let verification = null;
    if (req.query.verify === '1' || req.body.verify === true) {
      verification = await verifyCompany(entry);
      if (verification.ok) {
        entry.ats = verification.ats;
        entry.slug = verification.slug;
        entry.careers = entry.careers || verification.url;
        entry.verified = true;
        entry.disabled = false;
      }
    }

    insertOverlay(entry);
    logger.info({ company: entry.name, ats: entry.ats, verified: entry.verified }, 'company added via API');
    res.status(201).json({ success: true, company: presentDirectory(entry), verification });
  } catch (err) {
    logger.error({ err: err.message }, 'POST /api/companies/directory failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/companies/directory/:name — edit an existing company.
router.put('/directory/:name', (req, res) => {
  try {
    const target = req.params.name;
    const existing = findByName(target);
    if (!existing) return res.status(404).json({ success: false, error: 'company not found' });

    const { patch, errors } = readCompanyBody(req.body, { partial: true });
    if (errors.length) return res.status(400).json({ success: false, error: errors.join('; ') });

    // Renaming into another company's name would create a duplicate.
    if (patch.name && normName(patch.name) !== normName(existing.name)) {
      const clash = findByName(patch.name);
      if (clash) return res.status(409).json({ success: false, error: `"${patch.name}" already exists` });
    }
    // Changing ats/slug invalidates a previous verification — it must be re-proved.
    if ((patch.ats !== undefined && patch.ats !== existing.ats)
      || (patch.slug !== undefined && patch.slug !== existing.slug)) {
      patch.verified = false;
    }

    const saved = upsertOverlay(existing.name, patch);
    if (!saved) return res.status(404).json({ success: false, error: 'company not found' });
    res.json({ success: true, company: presentDirectory(saved) });
  } catch (err) {
    logger.error({ err: err.message }, 'PUT /api/companies/directory/:name failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/companies/directory/:name/enabled — { enabled: boolean }
router.patch('/directory/:name/enabled', (req, res) => {
  try {
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ success: false, error: 'body.enabled must be boolean' });
    }
    const existing = findByName(req.params.name);
    if (!existing) return res.status(404).json({ success: false, error: 'company not found' });

    const saved = upsertOverlay(existing.name, { disabled: !req.body.enabled });
    if (!saved) return res.status(404).json({ success: false, error: 'company not found' });
    res.json({ success: true, company: presentDirectory(saved) });
  } catch (err) {
    logger.error({ err: err.message }, 'PATCH directory enabled failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/companies/directory/:name — remove (base rows are tombstoned).
router.delete('/directory/:name', (req, res) => {
  try {
    const existing = findByName(req.params.name);
    if (!existing) return res.status(404).json({ success: false, error: 'company not found' });
    const result = removeFromOverlay(existing.name);
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error({ err: err.message }, 'DELETE directory failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Probe a company's ATS board for real. Uses the existing autoDetect probes —
 * a slug is only ever accepted because a live board answered on it, never
 * because it looked plausible.
 */
async function verifyCompany(company) {
  const hit = await autoDetect(company.name, {
    atsHint: company.ats ? [company.ats] : undefined,
    slugHint: company.slug ? [company.slug] : undefined
  }).catch(() => null);

  if (hit) return { ok: true, ats: hit.ats, slug: hit.slug, url: hit.url, jobs: hit.jobs, via: 'ats-probe' };

  if (company.careers) {
    const careers = await validateCareersUrl(company.careers).catch(() => null);
    if (careers?.ok) {
      return {
        ok: false, reachableCareersUrl: true, status: careers.status,
        detectedAts: careers.detectedAts || '', detectedSlug: careers.detectedSlug || '',
        via: 'careers-url',
        note: 'careers page reachable but no supported ATS board answered — left unverified'
      };
    }
  }
  return { ok: false, via: 'none', note: 'no live ATS board answered for this company' };
}

// POST /api/companies/directory/:name/verify — probe, and persist on success.
router.post('/directory/:name/verify', async (req, res) => {
  try {
    const existing = findByName(req.params.name);
    if (!existing) return res.status(404).json({ success: false, error: 'company not found' });

    const verification = await verifyCompany(existing);
    let saved = existing;
    if (verification.ok) {
      saved = upsertOverlay(existing.name, {
        ats: verification.ats,
        slug: verification.slug,
        careers: existing.careers || verification.url,
        verified: true,
        disabled: false
      }) || existing;
    }
    res.json({ success: true, verification, company: presentDirectory(saved) });
  } catch (err) {
    logger.error({ err: err.message }, 'POST directory verify failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/companies/stats — curated-directory rollup (config, not the DB table).
// Declared before '/' so it isn't shadowed. Powers the directory headline on
// the dashboard: how many companies, by category and priority.
router.get('/stats', (_req, res) => {
  try {
    res.json({ success: true, stats: getCompanyStats() });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/companies/stats failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// Shape a raw tracked_companies row for the Companies dashboard.
//
// The DB stores category/country/careers under the legacy column names
// (stack/hq/career_url); we expose clean aliases alongside the originals so
// the UI reads `category`/`country`/`careers` while existing consumers that
// read the raw columns keep working. verified/remoteFriendly/priority are
// re-hydrated from the seed metadata (the schema has no slot for them).
function presentCompany(c) {
  const meta = getCompanyMeta(c);
  return {
    ...c,
    category:        c.stack || '',
    country:         c.hq || '',
    careers:         c.career_url || '',
    priority:        meta.priority || '',
    verified:        meta.verified === true,
    remote_friendly: meta.remoteFriendly            // true | false | null (unknown)
  };
}

// GET /api/companies — list every tracked company, in name order.
router.get('/', async (_req, res) => {
  try {
    const companies = await db.getTrackedCompanies({ activeOnly: false });
    const shaped = companies.map(presentCompany);
    res.json({ success: true, count: shaped.length, companies: shaped });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/companies failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/companies/:id — toggle active flag. Body: { active: boolean }
router.patch('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).json({ success: false, error: 'invalid id' });
    if (typeof req.body?.active !== 'boolean') {
      return res.status(400).json({ success: false, error: 'body.active must be boolean' });
    }
    const updated = await db.setTrackedCompanyActive(id, req.body.active);
    if (!updated) return res.status(404).json({ success: false, error: 'not found' });
    res.json({ success: true, company: updated });
  } catch (err) {
    logger.error({ err: err.message }, 'PATCH /api/companies/:id failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
