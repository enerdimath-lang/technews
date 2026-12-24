/**
 * Company directory — categorised by domain, not by tier.
 *
 * Shape (module.exports):
 *   {
 *     esp:                 [Company, ...],
 *     emailInfrastructure: [Company, ...],
 *     deliverabilityTools: [Company, ...],
 *     marketingAutomation: [Company, ...],
 *     coldEmail:           [Company, ...],
 *     crm:                 [Company, ...],
 *     emailSecurity:       [Company, ...],
 *     cloudMessaging:      [Company, ...],
 *     saas:                [Company, ...],
 *     ecommerce:           [Company, ...],
 *     customerEngagement:  [Company, ...],
 *     emailValidation:     [Company, ...]
 *   }
 *
 * Scale
 * ─────
 *   This file holds only the hand-maintained base rows — the ones with a
 *   verified ATS slug. The bulk of the directory (200-1000 curated companies)
 *   lives in `data/companies-directory.json` and is merged in below through
 *   the same build() normaliser. Add new companies there, not here, unless
 *   you have a verified slug to pin.
 *
 * Company metadata:
 *   {
 *     name:           display name (mandatory)
 *     category:       display category (auto-stamped from bucket)
 *     website:        marketing site (may be '')
 *     careers:        careers page URL (may be '')
 *     ats:            greenhouse | lever | ashby | smartrecruiters | workable | '' (custom / unverified)
 *     slug:           board token used in the ATS URL (may be '')
 *     country:        ISO-2 HQ country code (may be '')
 *     remoteFriendly: boolean (default true — companies often list remote roles)
 *     priority:       High | Medium | Low   ← drives categoryAdjustment in matcher
 *     tier:           1 | 2 | 3            ← legacy scoring column; derived from priority
 *     disabled:       true → skipped by companyPortals until slug is verified
 *   }
 *
 * Validation rules
 * ────────────────
 *   • No duplicates or aliases. Sendinblue → keep only Brevo (its current name).
 *     Parent-owned brands share one entry (e.g. Twilio owns SendGrid + Segment).
 *   • No products / OSS as companies. KumoMTA, PowerMTA, Postfix, Listmonk,
 *     Mautic, Sendy → these are *skills* (see src/config/profile.js), not
 *     employers.
 *   • Only add a slug once you've verified it via
 *     `node scripts/autoDetect.js "<Company>"`. Guessed rows ship
 *     `disabled: true` so the poller doesn't hammer 404s.
 *
 * Adding another domain
 * ─────────────────────
 *   Add a new bucket key + call `build(...)` with a display category name.
 *   `getAllCompanies()` and `getCompanyCategory()` pick it up automatically.
 */

// Build a category bucket, auto-stamping shared metadata onto each row.
//
// `verified` defaults to false. We never trust a slug until the verification
// script (`node scripts/verify-companies.js`) has hit its live endpoint and
// flipped the flag. That way, a "guessed" slug can sit in this file safely —
// the poller and the ATS scripts both honour the verified/disabled flags.
function build(displayCategory, defaultPriority, rows) {
  return rows.map(r => {
    const priority = r.priority || defaultPriority;
    const tier = priority === 'High' ? 1 : priority === 'Medium' ? 2 : 3;
    const hasSlug = !!(r.ats && r.slug);
    return {
      name: r.name,
      category: displayCategory,
      website: r.website || '',
      careers: r.careers || '',
      ats: r.ats || '',
      slug: r.slug || '',
      country: r.country || '',
      remoteFriendly: r.remoteFriendly !== false,
      priority,
      tier,
      verified: r.verified === true,
      disabled: r.disabled != null ? r.disabled : !hasSlug
    };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Email Service Providers  (High priority: direct email infra employers)
// ─────────────────────────────────────────────────────────────────────────────
const esp = build('Email Service Provider', 'High', [
  { name: 'Twilio (SendGrid)',    website: 'https://sendgrid.com',     careers: 'https://boards.greenhouse.io/twilio',        ats: 'greenhouse', slug: 'twilio',        country: 'US' },
  { name: 'ActiveCampaign (Postmark)', website: 'https://activecampaign.com', careers: 'https://boards.greenhouse.io/activecampaign', ats: 'greenhouse', slug: 'activecampaign', country: 'US' },
  { name: 'Sinch (Mailgun, Mailjet)', website: 'https://sinch.com',     careers: '',                                            ats: 'greenhouse', slug: 'sinch',        country: 'SE', disabled: true },
  { name: 'MessageBird (SparkPost)',  website: 'https://bird.com',      careers: '',                                            ats: 'greenhouse', slug: 'messagebird',  country: 'NL', disabled: true },
  { name: 'Brevo',                website: 'https://brevo.com',        careers: '',                                            ats: 'lever',      slug: 'brevo',         country: 'FR', disabled: true },
  { name: 'Resend',               website: 'https://resend.com',       careers: '',                                            ats: 'ashby',      slug: 'resend',        country: 'US', disabled: true },
  { name: 'Elastic Email',        website: 'https://elasticemail.com', careers: '',                                            ats: '',            slug: '',              country: 'AE' },
  { name: 'SMTP2GO',              website: 'https://smtp2go.com',      careers: '',                                            ats: '',            slug: '',              country: 'NZ' },
  { name: 'Mailtrap',             website: 'https://mailtrap.io',      careers: '',                                            ats: '',            slug: '',              country: 'UA' },
  { name: 'SMTP.com',             website: 'https://smtp.com',         careers: '',                                            ats: '',            slug: '',              country: 'US' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// Marketing Automation  (Medium priority)
// ─────────────────────────────────────────────────────────────────────────────
const marketingAutomation = build('Marketing Automation', 'Medium', [
  { name: 'HubSpot',        website: 'https://hubspot.com',        careers: 'https://boards.greenhouse.io/hubspot',        ats: 'greenhouse', slug: 'hubspot',         country: 'US' },
  { name: 'Klaviyo',        website: 'https://klaviyo.com',        careers: 'https://boards.greenhouse.io/klaviyo',        ats: 'greenhouse', slug: 'klaviyo',         country: 'US' },
  { name: 'Braze',          website: 'https://braze.com',          careers: 'https://boards.greenhouse.io/braze',          ats: 'greenhouse', slug: 'braze',           country: 'US' },
  { name: 'Iterable',       website: 'https://iterable.com',       careers: 'https://boards.greenhouse.io/iterable',       ats: 'greenhouse', slug: 'iterable',        country: 'US' },
  { name: 'MoEngage',       website: 'https://moengage.com',       careers: 'https://jobs.lever.co/moengage',              ats: 'lever',      slug: 'moengage',        country: 'IN' },
  { name: 'Customer.io',    website: 'https://customer.io',        careers: '',                                             ats: '',            slug: '',                country: 'US' },
  { name: 'CleverTap',      website: 'https://clevertap.com',      careers: '',                                             ats: '',            slug: '',                country: 'IN' },
  { name: 'Adobe (Marketo)',website: 'https://adobe.com',          careers: '',                                             ats: '',            slug: '',                country: 'US' },
  { name: 'Oracle (Eloqua, Responsys)', website: 'https://oracle.com', careers: '',                                          ats: '',            slug: '',                country: 'US' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// Cold Email  (High priority: outbound email SaaS)
// ─────────────────────────────────────────────────────────────────────────────
const coldEmail = build('Cold Email', 'High', [
  { name: 'Instantly',   website: 'https://instantly.ai',   careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Smartlead',   website: 'https://smartlead.ai',   careers: '', ats: '', slug: '', country: 'IN' },
  { name: 'Lemlist',     website: 'https://lemlist.com',    careers: '', ats: '', slug: '', country: 'FR' },
  { name: 'Salesloft',   website: 'https://salesloft.com',  careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Outreach',    website: 'https://outreach.io',    careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Reply.io',    website: 'https://reply.io',       careers: '', ats: '', slug: '', country: 'UA' },
  { name: 'Mailshake',   website: 'https://mailshake.com',  careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Snov.io',     website: 'https://snov.io',        careers: '', ats: '', slug: '', country: 'UA' },
  { name: 'Apollo.io',   website: 'https://apollo.io',      careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Woodpecker',  website: 'https://woodpecker.co',  careers: '', ats: '', slug: '', country: 'PL' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// CRM  (Medium priority: email is a first-class feature)
// ─────────────────────────────────────────────────────────────────────────────
const crm = build('CRM', 'Medium', [
  { name: 'Freshworks',           website: 'https://freshworks.com', careers: 'https://apply.workable.com/freshworks/', ats: 'workable', slug: 'freshworks', country: 'IN' },
  { name: 'Salesforce',           website: 'https://salesforce.com', careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Zoho',                 website: 'https://zoho.com',       careers: '', ats: '', slug: '', country: 'IN' },
  { name: 'Microsoft Dynamics',   website: 'https://microsoft.com',  careers: '', ats: '', slug: '', country: 'US' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// Email Security  (Medium)
// ─────────────────────────────────────────────────────────────────────────────
const emailSecurity = build('Email Security', 'Medium', [
  { name: 'Proofpoint',           website: 'https://proofpoint.com',   careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Mimecast',             website: 'https://mimecast.com',     careers: '', ats: '', slug: '', country: 'UK' },
  { name: 'Barracuda',            website: 'https://barracuda.com',    careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Cisco Secure Email',   website: 'https://cisco.com',        careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Abnormal Security',    website: 'https://abnormalsecurity.com', careers: '', ats: '', slug: '', country: 'US' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// Cloud Messaging  (High: SMS/voice/email CPaaS)
// ─────────────────────────────────────────────────────────────────────────────
const cloudMessaging = build('Cloud Messaging', 'High', [
  { name: 'Infobip',   website: 'https://infobip.com',   careers: '', ats: '', slug: '', country: 'HR' },
  { name: 'Plivo',     website: 'https://plivo.com',     careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Vonage',    website: 'https://vonage.com',    careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Bandwidth', website: 'https://bandwidth.com', careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Kaleyra',   website: 'https://kaleyra.com',   careers: '', ats: '', slug: '', country: 'IN' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// SaaS  (Low: heavy-email-user SaaS; adjacent, not direct)
// ─────────────────────────────────────────────────────────────────────────────
const saas = build('SaaS', 'Low', [
  { name: 'Notion',    website: 'https://notion.so',   careers: 'https://jobs.ashbyhq.com/notion',   ats: 'ashby', slug: 'notion',    country: 'US' },
  { name: 'Zapier',    website: 'https://zapier.com',  careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Airtable',  website: 'https://airtable.com',careers: '', ats: '', slug: '', country: 'US' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// E-commerce  (Low: they send lots of email but roles are usually product-eng)
// ─────────────────────────────────────────────────────────────────────────────
const ecommerce = build('E-commerce', 'Low', [
  { name: 'Shopify',      website: 'https://shopify.com',     careers: 'https://boards.greenhouse.io/shopify',      ats: 'greenhouse', slug: 'shopify',     country: 'CA' },
  { name: 'BigCommerce',  website: 'https://bigcommerce.com', careers: 'https://boards.greenhouse.io/bigcommerce',  ats: 'greenhouse', slug: 'bigcommerce', country: 'US' },
  { name: 'Wix',          website: 'https://wix.com',         careers: '', ats: '', slug: '', country: 'IL' },
  { name: 'Squarespace',  website: 'https://squarespace.com', careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Automattic (WooCommerce)', website: 'https://automattic.com', careers: '', ats: '', slug: '', country: 'US' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// Customer Engagement / MarTech  (Medium)
// ─────────────────────────────────────────────────────────────────────────────
const customerEngagement = build('Customer Engagement', 'Medium', [
  { name: 'Segment (Twilio CDP)', website: 'https://segment.com',   careers: 'https://boards.greenhouse.io/twilio', ats: 'greenhouse', slug: 'twilio',    country: 'US' },
  { name: 'Tealium',              website: 'https://tealium.com',   careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Bloomreach',           website: 'https://bloomreach.com',careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Insider',              website: 'https://useinsider.com',careers: '', ats: '', slug: '', country: 'TR' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// Email Validation  (High: pure deliverability play)
// ─────────────────────────────────────────────────────────────────────────────
const emailValidation = build('Email Validation', 'High', [
  { name: 'NeverBounce', website: 'https://neverbounce.com', careers: '', ats: '', slug: '', country: 'US' },
  { name: 'ZeroBounce',  website: 'https://zerobounce.net',  careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Kickbox',     website: 'https://kickbox.com',     careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Emailable',   website: 'https://emailable.com',   careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Debounce',    website: 'https://debounce.io',     careers: '', ats: '', slug: '', country: 'US' },
  { name: 'Melissa',     website: 'https://melissa.com',     careers: '', ats: '', slug: '', country: 'US' }
]);

// ─────────────────────────────────────────────────────────────────────────────
// Email Infrastructure  (High: MTA vendors, mail hosting, SMTP relay infra)
// Base is empty — every row lives in data/companies-directory.json until one
// earns a verified slug.
// ─────────────────────────────────────────────────────────────────────────────
const emailInfrastructure = build('Email Infrastructure', 'High', []);

// ─────────────────────────────────────────────────────────────────────────────
// Deliverability Tools  (High: inbox placement, DMARC, seed testing, warm-up)
// ─────────────────────────────────────────────────────────────────────────────
const deliverabilityTools = build('Deliverability Tools', 'High', []);

// Bucket key → { displayCategory, defaultPriority }. Single source of truth for
// both the base rows above and the JSON directory merged in below. Adding a
// bucket here + a matching key in the directory file is all a new domain needs.
const BUCKET_META = {
  esp:                 { display: 'Email Service Provider', priority: 'High' },
  emailInfrastructure: { display: 'Email Infrastructure',    priority: 'High' },
  deliverabilityTools: { display: 'Deliverability Tools',    priority: 'High' },
  marketingAutomation: { display: 'Marketing Automation',    priority: 'Medium' },
  coldEmail:           { display: 'Cold Email',              priority: 'High' },
  crm:                 { display: 'CRM',                     priority: 'Medium' },
  emailSecurity:       { display: 'Email Security',          priority: 'Medium' },
  cloudMessaging:      { display: 'Cloud Messaging',         priority: 'High' },
  saas:                { display: 'SaaS',                    priority: 'Low' },
  ecommerce:           { display: 'E-commerce',              priority: 'Low' },
  customerEngagement:  { display: 'Customer Engagement',     priority: 'Medium' },
  emailValidation:     { display: 'Email Validation',        priority: 'High' }
};

const BASE_CATEGORIES = {
  esp,
  emailInfrastructure,
  deliverabilityTools,
  marketingAutomation,
  coldEmail,
  crm,
  emailSecurity,
  cloudMessaging,
  saas,
  ecommerce,
  customerEngagement,
  emailValidation
};

// ─────────────────────────────────────────────────────────────────────────────
// Curated directory (data/companies-directory.json).
//
// Read once at module load — this is static config, not a mutable store (that
// role belongs to the CLI overlay further down). Rows go through the same
// build() call as the base, so they inherit the "no slug ⇒ disabled + unverified"
// guarantee. A base row always wins a name collision: it's the one with the
// verified slug.
// ─────────────────────────────────────────────────────────────────────────────
const fs   = require('fs');
const path = require('path');

const DIRECTORY_PATH = path.join(__dirname, '..', '..', 'data', 'companies-directory.json');

function loadDirectory() {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(DIRECTORY_PATH, 'utf8'));
  } catch {
    return {};   // directory is optional — base rows still work
  }

  const merged = {};
  for (const [bucket, meta] of Object.entries(BUCKET_META)) {
    const rows = Array.isArray(raw[bucket]) ? raw[bucket] : [];
    const baseNames = new Set((BASE_CATEGORIES[bucket] || []).map(c => c.name.toLowerCase()));
    const fresh = rows.filter(r => r && r.name && !baseNames.has(String(r.name).toLowerCase()));
    merged[bucket] = build(meta.display, meta.priority, fresh);
  }
  return merged;
}

const DIRECTORY = loadDirectory();

const CATEGORIES = {};
for (const bucket of Object.keys(BUCKET_META)) {
  CATEGORIES[bucket] = [...(BASE_CATEGORIES[bucket] || []), ...(DIRECTORY[bucket] || [])];
}

// ─────────────────────────────────────────────────────────────────────────────
// CLI overlay (Phase 5.5).
//
// data/companies-overlay.json is a mutable JSON file managed by
// `scripts/company.js`. It has two lists:
//   { companies: [ ...Company ], deleted: [ "Name", ... ] }
//
// Merge rule:
//   • entries whose name matches a `deleted` entry are dropped
//   • entries whose name matches an overlay `companies` entry are dropped
//     from the base (overlay wins — enables `company:disable` on base rows)
//   • overlay `companies` are appended
//
// Overlay is read lazily and mtime-cached so this is safe to call per request.
// If the file doesn't exist the merge is a no-op.
// ─────────────────────────────────────────────────────────────────────────────
const OVERLAY_PATH = path.join(__dirname, '..', '..', 'data', 'companies-overlay.json');

let overlayCache = null;
let overlayMtime = -1;

// Stable identity for the "no overlay" case so downstream memoisation
// (getAllCompanies) sees a cache hit instead of a fresh object every call.
const EMPTY_OVERLAY = Object.freeze({ companies: [], deleted: [] });

function loadOverlay() {
  try {
    const stat = fs.statSync(OVERLAY_PATH);
    if (stat.mtimeMs === overlayMtime && overlayCache) return overlayCache;
    const data = JSON.parse(fs.readFileSync(OVERLAY_PATH, 'utf8'));
    overlayCache = {
      companies: Array.isArray(data.companies) ? data.companies : [],
      deleted:   Array.isArray(data.deleted)   ? data.deleted   : []
    };
    overlayMtime = stat.mtimeMs;
    return overlayCache;
  } catch {
    return EMPTY_OVERLAY;
  }
}

// Flat view for consumers that don't care about buckets (companyPortals, etc.).
// Dedup by (ats,slug) so shared-board entries (Segment + Twilio) don't double-fetch.
// Skips non-array values because module.exports carries the helpers alongside
// the buckets (see bottom of file).
function buildAllCompanies(overlay) {
  const deletedSet = new Set(overlay.deleted.map(n => String(n).toLowerCase()));
  const overlaidNames = new Set(overlay.companies.map(c => String(c.name || '').toLowerCase()));

  const seen = new Set();
  const out = [];

  // 1. Base entries — skip any name that the overlay overrides or deletes.
  for (const bucket of Object.values(CATEGORIES)) {
    if (!Array.isArray(bucket)) continue;
    for (const c of bucket) {
      const name = String(c.name || '').toLowerCase();
      if (deletedSet.has(name) || overlaidNames.has(name)) continue;
      const key = c.ats && c.slug ? `${c.ats}:${c.slug}` : `name:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
  }

  // 2. Overlay entries — deduped against each other by (ats,slug) or name.
  for (const c of overlay.companies) {
    const name = String(c.name || '').toLowerCase();
    if (deletedSet.has(name)) continue;
    const key = c.ats && c.slug ? `${c.ats}:${c.slug}` : `name:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

// Memoised against the overlay cache object — loadOverlay() hands back the same
// object identity until the overlay file's mtime changes, so the merged list is
// rebuilt exactly once per overlay edit rather than once per request. At 200-1000
// companies that matters: getAllCompanies() is called per job during scoring.
let allCache = null;
let allCacheOverlay = null;

function getAllCompanies() {
  const overlay = loadOverlay();
  if (allCache && overlay === allCacheOverlay) return allCache;
  allCache = buildAllCompanies(overlay);
  allCacheOverlay = overlay;
  return allCache;
}

// ── Registry: every tracked company, keyed by name ───────────────────────────
//
// Distinct from getAllCompanies() on purpose. That function answers "which
// boards should the poller hit?" and therefore dedups by (ats, slug) — two
// brands sharing one Greenhouse board are one fetch. This function answers
// "what do we know about the company on this job posting?", where that dedup
// is actively harmful: it drops Twilio (SendGrid) in favour of whichever
// same-board sibling was iterated first, and the job's priority/category
// lookup then misses entirely.
//
// Registry rules: deleted names dropped, overlay wins by name, no slug dedup.
function buildRegistry(overlay) {
  const deletedSet = new Set(overlay.deleted.map(n => String(n).toLowerCase()));
  const byName = new Map();

  // Skip non-array values: module.exports is CATEGORIES with the helper
  // functions hung off it, so Object.values() sees those too.
  for (const bucket of Object.values(CATEGORIES)) {
    if (!Array.isArray(bucket)) continue;
    for (const c of bucket) {
      const name = String(c.name || '').toLowerCase();
      if (!name || deletedSet.has(name)) continue;
      byName.set(name, c);
    }
  }
  for (const c of overlay.companies) {
    const name = String(c.name || '').toLowerCase();
    if (!name || deletedSet.has(name)) continue;
    byName.set(name, c);   // overlay overrides base
  }
  return byName;
}

let registryCache = null;
let registryOverlay = null;

function getCompanyRegistry() {
  const overlay = loadOverlay();
  if (registryCache && overlay === registryOverlay) return registryCache;
  registryCache = buildRegistry(overlay);
  registryOverlay = overlay;
  return registryCache;
}

/** Every tracked company, undeduped — the metadata view. */
function getCompanyDirectory() {
  return [...getCompanyRegistry().values()];
}

function getCompaniesByPriority(priority) {
  return getCompanyDirectory().filter(c => c.priority === priority);
}

/**
 * Exact-then-fuzzy company lookup by display name. Fuzzy handles the
 * parenthetical-brand rows ("SendGrid" → "Twilio (SendGrid)").
 * Returns null when the company isn't tracked.
 */
function getCompanyByName(companyName) {
  if (!companyName) return null;
  const n = String(companyName).trim().toLowerCase();
  const exact = getCompanyRegistry().get(n);
  if (exact) return exact;

  for (const c of getCompanyRegistry().values()) {
    const base = c.name.toLowerCase().split(' (')[0];
    if (c.name.toLowerCase().includes(n) || n.includes(base)) return c;
  }
  return null;
}

/** Priority of a tracked company, or '' when untracked. Drives match scoring. */
function getCompanyPriority(companyName) {
  return getCompanyByName(companyName)?.priority || '';
}

/** Directory rollup for the dashboard / CLI: totals by category and priority. */
function getCompanyStats() {
  const all = getCompanyDirectory();
  const byCategory = {};
  const byPriority = { High: 0, Medium: 0, Low: 0 };
  let verified = 0;
  let enabled = 0;
  let remoteFriendly = 0;

  for (const c of all) {
    byCategory[c.category] = (byCategory[c.category] || 0) + 1;
    if (byPriority[c.priority] != null) byPriority[c.priority]++;
    if (c.verified) verified++;
    if (!c.disabled) enabled++;
    if (c.remoteFriendly) remoteFriendly++;
  }
  return { total: all.length, verified, enabled, remoteFriendly, byCategory, byPriority };
}

// Case-insensitive display-name → category lookup (used by generic job sources
// to tag scraped jobs from tracked companies).
function getCompanyCategory(companyName) {
  return getCompanyByName(companyName)?.category || '';
}

module.exports = CATEGORIES;
module.exports.BUCKET_META        = BUCKET_META;
module.exports.getAllCompanies    = getAllCompanies;      // poll list  (slug-deduped)
module.exports.getCompanyDirectory = getCompanyDirectory; // metadata view (undeduped)
module.exports.getCompanyCategory = getCompanyCategory;
module.exports.getCompanyByName   = getCompanyByName;
module.exports.getCompanyPriority = getCompanyPriority;
module.exports.getCompanyStats    = getCompanyStats;
module.exports.getCompaniesByPriority = getCompaniesByPriority;
