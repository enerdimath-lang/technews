/**
 * Job Intelligence Engine.
 *
 *   analyzeJob(job, matchResult, companyMeta?) → IntelligenceReport
 *
 * The engine is a pure transformer over data that the matcher and companies
 * config already produced — it never re-scores or re-parses the job. All
 * decisions come from src/config/intelligence.js.
 *
 * Output shape:
 *   {
 *     recommendation:  'Apply Immediately' | 'Strong Match' | ... | 'Skip',
 *     readiness:       'Ready' | 'Mostly Ready' | 'Needs Preparation' | 'Not Suitable',
 *     matchedSkills:   string[]   // all skills that matched (deliv + infra)
 *     missingSkills:   string[]
 *     criticalMissing: string[]
 *     requiredTechnologies: string[]   // detected via config.requiredTechDetectors
 *     studyTopics:     string[]
 *     scoreMax:        { … }         // the most each part can score in this profile
 *     scoreBreakdown:  { title, skill, experience, infrastructure, company, location, total }
 *     summary:         string        // one-sentence templated summary
 *     companyInfo:     { category, ats, priority, verified, remoteFriendly, highlight }
 *   }
 *
 * The engine is a small LRU cache so re-serving the same job many times
 * (list requests, pagination) doesn't re-compute the report. Cache key comes
 * from config.cacheKeyFields.
 */

const config = require('../config/intelligence');
const profile = require('../config/profile');

// ── Tiny LRU (Map keeps insertion order; delete-then-set moves to MRU) ───────
const LRU_MAX = 500;
const cache = new Map();

function cacheGet(k) {
  if (!cache.has(k)) return null;
  const v = cache.get(k);
  cache.delete(k); cache.set(k, v);
  return v;
}
function cacheSet(k, v) {
  if (cache.has(k)) cache.delete(k);
  cache.set(k, v);
  if (cache.size > LRU_MAX) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
}
function cacheKey(job) {
  return config.cacheKeyFields.map(f => String(job?.[f] ?? '')).join('|');
}

// ── Helpers ─────────────────────────────────────────────────────────────────
function collectCriticalNames(profile) {
  const set = new Set();
  for (const bucket of Object.values(profile.skills || {})) {
    for (const s of (bucket || [])) if (s.critical) set.add(s.name);
  }
  return set;
}

function pickRecommendation(ctx) {
  for (const rule of config.recommendations) {
    if (ctx.score < rule.score) continue;
    if (rule.minCritical != null && ctx.matchedCriticalCount < rule.minCritical) continue;
    if (rule.requireCategory && ctx.categoryMatters && !rule.requireCategory.includes(ctx.category)) continue;
    if (rule.forbidCategory  &&  rule.forbidCategory.includes(ctx.category)) continue;
    return rule.label;
  }
  return 'Skip';
}

function pickReadiness(missingCritical, missingImportantCount) {
  for (const rule of config.readiness) {
    if (missingCritical <= rule.missingCritical
        && (rule.maxMissingImportant == null || missingImportantCount <= rule.maxMissingImportant)) {
      return rule.label;
    }
  }
  return 'Not Suitable';
}

function detectRequiredTechnologies(text) {
  const found = new Set();
  for (const { name, pattern } of (config.requiredTechDetectors || [])) {
    if (pattern.test(text)) found.add(name);
  }
  return [...found];
}

function computeStudyTopics(missingSkills) {
  const map = config.studyTopicMap || {};
  const out = [];
  for (const s of missingSkills) {
    if (map[s]) out.push(map[s]);
    else out.push(s);
  }
  return [...new Set(out)];
}

function renderTemplate(str, vars) {
  return String(str).replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ''));
}

function pickSummary(ctx) {
  for (const t of (config.summaryTemplates || [])) {
    if (t.pick(ctx)) return renderTemplate(t.template, ctx);
  }
  return '';
}

// ── Main ────────────────────────────────────────────────────────────────────
/**
 * @param {object} job              raw job row (with company_category set)
 * @param {object} matchResult      output of matchJob(job) — reused, not recomputed
 * @param {object} [companyMeta]    row from companies config (for ats/priority/verified/remoteFriendly)
 * @returns {object} intelligence report
 */
function analyzeJob(job, matchResult, companyMeta = {}) {
  const matchedProfile = profile.byId(matchResult?.profileId) || profile;
  const key = `${matchedProfile.id}|${cacheKey({ ...job, match_score: matchResult?.score })}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const matched = [...(matchResult.matchedDeliverability || []), ...(matchResult.matchedInfrastructure || [])];
  const missing = [...(matchResult.missingDeliverability || []), ...(matchResult.missingInfrastructure || [])];

  const criticals = collectCriticalNames(matchedProfile);
  const matchedCritical = matched.filter(s => criticals.has(s));
  const missingCritical = missing.filter(s => criticals.has(s));

  const category = job.company_category || companyMeta.category || '';
  const bd = matchResult.breakdown || {};

  const scoreBreakdown = {
    title:           bd.title          ?? bd.role ?? 0,   // role match (aliased)
    skill:           (bd.deliverability ?? 0) + (bd.infrastructure ?? 0),
    experience:      bd.experience     ?? 0,
    infrastructure:  bd.infrastructure ?? 0,
    companyPriority: bd.companyPriority ?? 0,
    remote:          bd.remote         ?? 0,
    company:         bd.category       ?? 0,   // signed adjustment from category
    location:        bd.location       ?? 0,
    total:           matchResult.score ?? 0
  };

  const requiredTechnologies = detectRequiredTechnologies(
    `${job.job_title || ''} ${job.description || ''}`
  );

  // "Important missing" is the count of *deliverability* skills still absent
  // — infrastructure gaps are treated as nice-to-have, not blocking. This is
  // what the readiness rules in config.readiness.maxMissingImportant compare.
  const readiness = pickReadiness(
    missingCritical.length,
    (matchResult.missingDeliverability || []).length
  );

  const W = matchedProfile.weights;
  const scoreMax = { title: W.role, skill: W.deliverability + W.infrastructure, companyPriority: W.companyPriority, experience: W.experience, remote: W.remote, location: W.location };

  const templateCtx = {
    profileLabel:      matchedProfile.label,
    score:             matchResult.score,
    matchedDeliverability: matchResult.matchedDeliverability || [],
    matchedCount:      matched.length,
    matchedCriticalCount: matchedCritical.length,
    deliverabilityTop: (matchResult.matchedDeliverability || []).slice(0, 4).join(', '),
    topMissing:        missing.slice(0, 3).join(', ') || 'none',
    company:           job.company_name || 'this company',
    category:          category || 'uncategorized'
  };

  const recommendation = pickRecommendation({
    score: matchResult.score,
    matchedCriticalCount: matchedCritical.length,
    category,
    categoryMatters: Object.keys(matchedProfile.categoryAdjustments || {}).length > 0
  });

  const summary = pickSummary(templateCtx);

  const studyTopics = computeStudyTopics(missingCritical.length ? missingCritical : missing.slice(0, 5));

  const companyInfo = {
    category,
    ats:            companyMeta.ats || '',
    priority:       companyMeta.priority || '',
    verified:       !!companyMeta.verified,
    remoteFriendly: companyMeta.remoteFriendly !== false,
    highlight:      (config.highlightPriorities || []).includes(companyMeta.priority)
  };

  const report = {
    recommendation,
    readiness,
    matchedSkills:        matched,
    missingSkills:        missing,
    criticalMissing:      missingCritical,
    requiredTechnologies,
    studyTopics,
    scoreBreakdown,
    scoreMax,
    summary,
    companyInfo
  };

  cacheSet(key, report);
  return report;
}

function clearCache() { cache.clear(); }

module.exports = { analyzeJob, clearCache };
