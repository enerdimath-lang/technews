/**
 * Weighted skill matcher (Email Infrastructure & Deliverability edition).
 * Returns { score: 0..100, matched: [...], normalized: '...' }
 *
 * Used by:
 *   - companyPortals.js  → MIN_SKILL_SCORE gate (drop obviously off-topic postings)
 *   - scoring.js         → DB `score` column via scoreJob(job)
 *
 * Positive weights reflect "how strongly does this keyword signal an email
 * infra / deliverability role?" Negative weights push generic non-email
 * software down.
 */

const { rules: SKILL_NORMALIZATION_RULES } = require('../config/skillNormalization');

const SKILLS = [
  // ── Role signals ──
  { pattern: /\bemail\s+infrastructure\b/i,  weight: 40 },
  { pattern: /\bemail\s+deliverability\b/i,  weight: 40 },
  { pattern: /\bdeliverability\b/i,          weight: 30 },
  { pattern: /\bemail\s+platform\b/i,        weight: 25 },
  { pattern: /\bemail\s+operations\b/i,      weight: 20 },
  { pattern: /\bmessaging\s+infrastructure\b/i, weight: 25 },
  { pattern: /\bmarketing\s+automation\b/i,  weight: 20 },
  { pattern: /\besp\b/i,                      weight: 15 },

  // ── MTAs & SMTP stack ──
  { pattern: /\bkumo\s*mta\b/i,               weight: 35 },
  { pattern: /\bpower\s*mta\b/i,              weight: 30 },
  { pattern: /\bsmtp\b/i,                     weight: 25 },
  { pattern: /\bsmtp\s+relay\b/i,             weight: 15 },
  { pattern: /\baws\s+ses\b|\bamazon\s+ses\b/i, weight: 20 },
  { pattern: /\bmta\b/i,                       weight: 10 },

  // ── Authentication & DNS ──
  { pattern: /\bspf\b/i,   weight: 12 },
  { pattern: /\bdkim\b/i,  weight: 12 },
  { pattern: /\bdmarc\b/i, weight: 12 },
  { pattern: /\bbimi\b/i,  weight: 6 },
  { pattern: /\bdns\b/i,   weight: 8 },
  { pattern: /\bmx\s+records?\b/i, weight: 6 },
  { pattern: /\bemail\s+authentication\b/i, weight: 12 },

  // ── Deliverability practice ──
  { pattern: /\binbox\s+placement\b/i, weight: 12 },
  { pattern: /\bwarm[\s-]?up\b/i,      weight: 10 },
  { pattern: /\bip\s+rotation\b/i,     weight: 10 },
  { pattern: /\btraffic\s+shaping\b/i, weight: 8 },
  { pattern: /\bbounce\s+processing\b/i, weight: 8 },
  { pattern: /\bcomplaint\s+handling\b/i, weight: 8 },
  { pattern: /\bfeedback\s+loop\b/i,   weight: 6 },
  { pattern: /\bemail\s+routing\b/i,   weight: 6 },
  { pattern: /\bcampaign\s+automation\b/i, weight: 8 },

  // ── Adjacent infra ──
  { pattern: /\baws\s+lambda\b|\blambda\b/i,  weight: 6 },
  { pattern: /\bkafka\b/i,                     weight: 8 },
  { pattern: /\bsnowflake\b/i,                 weight: 5 },
  { pattern: /\bpostgres(?:ql)?\b/i,           weight: 5 },
  { pattern: /\bredis\b/i,                     weight: 4 },
  { pattern: /\brabbit\s*mq\b/i,               weight: 4 },
  { pattern: /\blinux\b/i,                     weight: 4 },
  { pattern: /\bnode\.?js\b/i,                 weight: 5 },
  { pattern: /\bpython\b/i,                    weight: 5 },
  { pattern: /\btypescript\b/i,                weight: 3 },
  { pattern: /\bwebhooks?\b/i,                 weight: 5 },
  { pattern: /\brest(?:ful)?\s*apis?\b/i,      weight: 4 },
  { pattern: /\bgrafana\b/i,                   weight: 3 },
  { pattern: /\bprometheus\b/i,                weight: 3 },
  { pattern: /\bcloudwatch\b/i,                weight: 3 },

  // ── Negative signals — non-email software roles ──
  { pattern: /\bfront[\s-]?end\b/i,            weight: -20 },
  { pattern: /\bandroid\b|\bflutter\b|\breact\s+native\b/i, weight: -25 },
  { pattern: /\bgame\s+(?:developer|designer|engineer)\b/i, weight: -25 },
  { pattern: /\bgraphic\s+designer\b/i,        weight: -30 },
  { pattern: /\bcontent\s+writer\b|\bcopywriter\b/i, weight: -25 },
  { pattern: /\bseo\b/i,                        weight: -15 },
  { pattern: /\bsales\s+(?:manager|executive)\b/i, weight: -25 },
  { pattern: /\brecruiter\b/i,                  weight: -25 },
  { pattern: /\bcustomer\s+support\b|\bbpo\b/i, weight: -20 },
  { pattern: /\bdata\s+entry\b/i,               weight: -25 },
  { pattern: /\bmanual\s+tester\b/i,            weight: -20 },
  { pattern: /\bintern(?:ship)?\b/i,            weight: -30 },
  { pattern: /\bsenior\s+(?:staff|principal)\b/i, weight: -10 }
];

const MAX_POSSIBLE = SKILLS
  .filter(s => s.weight > 0)
  .reduce((a, b) => a + b.weight, 0);

function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9+.#\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSkillText(text = '') {
  const raw = String(text ?? '').trim();
  if (!raw) return '';

  const normalized = raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.+#\-\s]/g, ' ')
    .replace(/[.#+-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const rule of SKILL_NORMALIZATION_RULES) {
    if (rule.pattern.test(normalized)) return rule.canonical;
  }

  return normalized;
}

function normalizeSkillList(skills = []) {
  const out = [];
  const seen = new Set();
  for (const skill of skills || []) {
    const label = typeof skill === 'string' ? skill : (skill?.name || skill?.label || skill?.value || '');
    const normalized = normalizeSkillText(label);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(typeof skill === 'string' ? label : (skill?.name || skill?.label || skill?.value || label));
  }
  return out;
}

function scoreText(text) {
  const normalized = normalize(text);
  let raw = 0;
  const matched = [];
  for (const { pattern, weight } of SKILLS) {
    if (pattern.test(text)) {
      raw += weight;
      if (weight > 0) matched.push(pattern.source);
    }
  }
  const pct = Math.max(0, Math.min(100, Math.round((raw / MAX_POSSIBLE) * 100)));
  return { score: pct, rawScore: raw, matched, normalized };
}

module.exports = {
  scoreText,
  normalize,
  normalizeSkillText,
  normalizeSkillList,
  SKILLS,
  SKILL_NORMALIZATION_RULES
};
