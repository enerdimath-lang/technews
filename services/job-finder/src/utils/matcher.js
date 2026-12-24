/**
 * Profile-driven job matcher.
 *
 * The final score blends six signals, each weighted in profile.weights:
 *
 *   role            → title lands in one of the profile's role families
 *                     (src/config/roleFamilies.js), scaled by the family weight
 *   deliverability  ⎫ "skill match" — how many of your deliverability /
 *   infrastructure  ⎭ infrastructure skills the posting asks for
 *   companyPriority → is the employer High / Medium / Low priority (or untracked)
 *   experience      → does the stated experience band fit yearsOfExperience
 *   remote          → remote posting (when profile.preferRemote)
 *   location        → posting sits in preferredLocations
 *
 * A category adjustment (profile.categoryAdjustments) is applied after the
 * weighted sum and the result is clamped to 0..100.
 *
 * Returns (superset of the historical shape — nothing was removed):
 *   {
 *     score,                     // 0..100 (rounded)
 *     profileId, profileLabel,   // the profile this score comes from
 *     roleFamily,                // { id, label, weight } | null
 *     roleFamilies,              // all matching families, strongest first
 *     matchedKeywords, missingKeywords,
 *     matchedDeliverability, missingDeliverability,
 *     matchedInfrastructure, missingInfrastructure,
 *     deliverabilityScore, infrastructureScore,
 *     breakdown: { role, title, deliverability, infrastructure,
 *                  companyPriority, experience, remote, location, category },
 *     reason
 *   }
 *
 * `breakdown.title` is kept as an alias of `breakdown.role` so existing
 * consumers (intelligence.js, the dashboard) keep working unchanged.
 */

const profile = require('../config/profile');
const { normalizeSkillText, normalizeSkillList } = require('./skillMatcher');
const { matchRoleFamilies } = require('../config/roleFamilies');
const { jobExperience } = require('./experience');
const { getCompanyPriority } = require('../config/companies');

function skillMatches(skill, blob, normalizedBlob) {
  const patternHit = (skill.patterns || []).some(p => p.test(blob));
  if (patternHit) return true;

  const aliases = [skill.name, ...(skill.aliases || [])];
  return aliases.some(alias => {
    const normalizedAlias = normalizeSkillText(alias);
    return normalizedAlias && normalizedBlob.includes(normalizedAlias);
  });
}

/**
 * @param saturation  fraction of the bucket's total skill-weight a posting must
 *   mention to earn full marks. Real job descriptions never list all 19
 *   deliverability skills, so scoring against the full total (saturation=1)
 *   compresses even perfect matches into the low teens. At 0.4, covering ~40%
 *   of the weighted skills is treated as a full skill match. Clamped to [0,1].
 */
function scoreSkillBucket(bucket, blob, normalizedBlob, maxWeight, saturation = 1) {
  const matched = [];
  const missing = [];
  const missingCritical = [];
  let raw = 0;
  let max = 0;
  for (const s of bucket) {
    max += s.weight;
    const hit = skillMatches(s, blob, normalizedBlob);
    if (hit) {
      raw += s.weight;
      matched.push(s.name);
    } else {
      missing.push(s.name);
      if (s.critical) missingCritical.push(s.name);
    }
  }
  const denom = max * Math.min(1, Math.max(0.05, saturation));
  const coverage = denom > 0 ? Math.min(1, raw / denom) : 0;
  const score = Math.round(coverage * maxWeight);
  return {
    score,
    matched: normalizeSkillList(matched),
    missing: normalizeSkillList(missing),
    missingCritical: normalizeSkillList(missingCritical)
  };
}

const DEFAULT_WEIGHTS = {
  role: 30, deliverability: 25, infrastructure: 10,
  companyPriority: 12, experience: 8, remote: 8, location: 7
};

/**
 * Scores a job. With no profile given, every active profile scores it and the
 * best result is returned, a profile whose roles include the title going first.
 * `profileScores` lists them all.
 */
function matchJob(job, cfg) {
  if (cfg) return scoreFor(job, cfg);
  const results = profile.active.map(p => scoreFor(job, p));
  const best = results.reduce((a, b) => (!!b.roleFamily - !!a.roleFamily || b.score - a.score) > 0 ? b : a); // a tie keeps the main profile
  return { ...best, profileScores: Object.fromEntries(results.map(r => [r.profileId, r.score])) };
}

function scoreFor(job, cfg) {
  const title       = job.job_title || '';
  const description = job.description || '';
  const tags        = Array.isArray(job.tags) ? job.tags.join(' ') : (job.tags || '');
  const blob        = `${title} ${description} ${tags}`;

  const W = cfg.weights || DEFAULT_WEIGHTS;

  // ── Role family match ──
  // The title must fall into one of the profile's target families. Score scales by the
  // family's own weight (1.0 for core roles, lower for adjacent ones like
  // marketing-automation-specialist). No family → 0, which is what keeps
  // out-of-scope jobs from clearing the 70 threshold on skills alone.
  const roleFamilies = matchRoleFamilies(title, blob, { profile: cfg.id });
  const roleFamily = roleFamilies[0] || null;
  const roleScore = roleFamily ? Math.round(W.role * roleFamily.weight) : 0;

  // ── Skill buckets ──
  const deliverability = cfg.skills?.deliverability || [];
  const infrastructure = cfg.skills?.infrastructure || [];

  const sat = cfg.skillSaturation || {};
  const normalizedBlob = normalizeSkillText(blob); // once per job, not once per skill
  const delivRes = scoreSkillBucket(deliverability, blob, normalizedBlob, W.deliverability, sat.deliverability ?? 0.4);
  const infraRes = scoreSkillBucket(infrastructure, blob, normalizedBlob, W.infrastructure, sat.infrastructure ?? 0.5);

  // ── Company priority ──
  // company_priority may be pre-stamped (e.g. from companyPortals); otherwise
  // resolve it from the directory by name. Untracked → 'unknown' band.
  const priorityScores = cfg.companyPriorityScores
    || { High: 1.0, Medium: 0.6, Low: 0.25, unknown: 0.3 };
  const priorityBand = job.company_priority
    || getCompanyPriority(job.company_name)
    || 'unknown';
  const priorityFactor = priorityScores[priorityBand] != null
    ? priorityScores[priorityBand]
    : priorityScores.unknown;
  const priorityScore = Math.round((W.companyPriority || 0) * priorityFactor);

  // ── Experience ──
  let expScore = 0;
  const need = jobExperience(job);
  if (need) {
    if (need.min <= cfg.yearsOfExperience && (need.max === null || need.max >= cfg.yearsOfExperience)) {
      expScore = W.experience;
    } else if (Math.abs(need.min - cfg.yearsOfExperience) <= 1) {
      expScore = Math.round(W.experience * 0.5);
    }
  } else {
    expScore = Math.round(W.experience * 0.5); // unknown — partial credit
  }

  // ── Remote ──
  const loc = (job.location || '').toLowerCase();
  const isRemote = !!job.remote || /\bremote\b|\bwfh\b|\bwork\s+from\s+home\b/.test(`${loc} ${blob.toLowerCase()}`);
  let remoteScore = 0;
  if (cfg.preferRemote !== false) {
    remoteScore = isRemote ? (W.remote || 0) : 0;
  } else {
    remoteScore = W.remote || 0; // remote-agnostic → full credit either way
  }

  // ── Location ──
  let locScore = Math.round((W.location || 0) * 0.3);
  if (isRemote) {
    locScore = W.location || 0;
  } else if ((cfg.preferredLocations || []).some(l => loc.includes(l.toLowerCase()))) {
    locScore = W.location || 0;
  }

  const base = roleScore + delivRes.score + infraRes.score
    + priorityScore + expScore + remoteScore + locScore;

  // ── Category adjustment (bonus for email-infra employers, penalty for
  //    adjacent SaaS / E-commerce). Configured in profile.categoryAdjustments.
  const cat = job.company_category || '';
  const catAdjust = (cfg.categoryAdjustments && cat && cfg.categoryAdjustments[cat] != null)
    ? cfg.categoryAdjustments[cat]
    : 0;
  const total = Math.max(0, Math.min(100, base + catAdjust));

  // ── Reason ──
  const parts = [];
  if (roleFamily) parts.push(`role "${roleFamily.label}"`);
  const matchedAll = [...delivRes.matched, ...infraRes.matched];
  if (matchedAll.length) {
    parts.push(`${matchedAll.length} skills: ${matchedAll.slice(0, 4).join(', ')}`);
  }
  if (priorityBand !== 'unknown') parts.push(`${priorityBand}-priority company`);
  if (expScore === W.experience) parts.push(`${cfg.yearsOfExperience}yr exp fit`);
  else if (expScore > 0 && need) parts.push('exp close');
  if (remoteScore && isRemote) parts.push('remote');
  if (locScore === W.location && !isRemote) parts.push('preferred location');
  if (catAdjust !== 0) parts.push(`${catAdjust > 0 ? '+' : ''}${catAdjust} category "${cat}"`);
  if (delivRes.missingCritical.length) parts.push(`missing critical: ${delivRes.missingCritical.join(', ')}`);
  const reason = parts.join('; ') || 'no strong signals';

  const roleLabel = roleFamily ? roleFamily.label : '';
  const matchedKeywords = normalizeSkillList([roleLabel, ...matchedAll].filter(Boolean));
  const missingKeywords = normalizeSkillList([...delivRes.missing, ...infraRes.missing]);

  return {
    score: total,
    profileId: cfg.id,
    profileLabel: cfg.label,
    roleFamily,
    roleFamilies,
    matchedKeywords,
    missingKeywords,
    matchedDeliverability: delivRes.matched,
    missingDeliverability: delivRes.missing,
    matchedInfrastructure: infraRes.matched,
    missingInfrastructure: infraRes.missing,
    deliverabilityScore: delivRes.score,
    infrastructureScore: infraRes.score,
    breakdown: {
      role: roleScore,
      title: roleScore,            // alias — kept for existing consumers
      deliverability: delivRes.score,
      infrastructure: infraRes.score,
      companyPriority: priorityScore,
      experience: expScore,
      remote: remoteScore,
      location: locScore,
      category: catAdjust
    },
    reason
  };
}

module.exports = { matchJob };
