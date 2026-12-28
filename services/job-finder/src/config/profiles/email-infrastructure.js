/**
 * Email Infrastructure & Deliverability profile.
 *
 * One of the active profiles: see src/config/profile.js. To target another kind
 * of role, add a file with the same shape to this directory, list it there, and
 * give it title families in src/config/roleFamilies.js.
 */

const { ROLE_FAMILIES } = require('../roleFamilies');

module.exports = {
  id: 'email-infrastructure',
  label: 'Email Infrastructure',
  role: 'Email Infrastructure Engineer',
  yearsOfExperience: 2,

  // Role scope lives in src/config/roleFamilies.js — the single allow-list that
  // both the discovery filter and the matcher read. `targetTitles` is derived
  // from it so the two can never drift apart.
  targetTitles: ROLE_FAMILIES.map(f => f.label.toLowerCase()),

  /**
   * Skills — two buckets so scoring can weight them separately
   * (deliverability 40 %, infrastructure 15 %). Add / retune freely.
   */
  skills: {
    deliverability: [
      { name: 'Email Deliverability', patterns: [/\bemail\s+deliverability\b/i, /\bdeliverability\b/i], weight: 20, critical: true },
      { name: 'SMTP',                 patterns: [/\bsmtp\b/i, /\bsmtp\s+relay\b/i],                    weight: 15, critical: true },
      { name: 'KumoMTA',              patterns: [/\bkumo\s*mta\b/i],                                    weight: 15 },
      { name: 'PowerMTA',             patterns: [/\bpower\s*mta\b/i],                                   weight: 10 },
      { name: 'AWS SES',              patterns: [/\baws\s+ses\b/i, /\bamazon\s+ses\b/i, /\bsimple\s+email\s+service\b/i], weight: 10 },
      { name: 'SPF',                  patterns: [/\bspf\b/i],   weight: 8 },
      { name: 'DKIM',                 patterns: [/\bdkim\b/i],  weight: 8 },
      { name: 'DMARC',                patterns: [/\bdmarc\b/i], weight: 8 },
      { name: 'BIMI',                 patterns: [/\bbimi\b/i],  weight: 4 },
      { name: 'DNS',                  patterns: [/\bdns\b/i, /\bmx\s+records?\b/i], weight: 6 },
      { name: 'Email Authentication', patterns: [/\bemail\s+authentication\b/i],    weight: 6 },
      { name: 'Email Warm-up',        patterns: [/\bwarm[\s-]?up\b/i, /\bip\s+warm[\s-]?up\b/i], weight: 6 },
      { name: 'Traffic Shaping',      patterns: [/\btraffic\s+shaping\b/i, /\brate[\s-]?limit/i], weight: 4 },
      { name: 'Inbox Placement',      patterns: [/\binbox\s+placement\b/i, /\binboxing\b/i],      weight: 6 },
      { name: 'Bounce Processing',    patterns: [/\bbounce\s+processing\b/i, /\bbounces?\b/i],    weight: 4 },
      { name: 'Complaint Handling',   patterns: [/\bcomplaint\s+handling\b/i, /\bcomplaints?\b/i],weight: 4 },
      { name: 'Feedback Loops',       patterns: [/\bfeedback\s+loops?\b/i],                       weight: 4 },
      { name: 'Campaign Automation',  patterns: [/\bcampaign\s+automation\b/i, /\bemail\s+campaigns?\b/i], weight: 6 },
      { name: 'Marketing Automation', patterns: [/\bmarketing\s+automation\b/i, /\besp\b/i],      weight: 6 }
    ],
    infrastructure: [
      { name: 'AWS Lambda', patterns: [/\baws\s+lambda\b/i, /\blambda\b/i], weight: 6 },
      { name: 'Linux',      patterns: [/\blinux\b/i],                       weight: 5 },
      { name: 'Bash',       patterns: [/\bbash\b/i, /\bshell\s+script/i],   weight: 3 },
      { name: 'Kafka',      patterns: [/\bkafka\b/i],                        weight: 6 },
      { name: 'Snowflake',  patterns: [/\bsnowflake\b/i],                    weight: 4 },
      { name: 'PostgreSQL', patterns: [/\bpostgres(?:ql)?\b/i],              weight: 5 },
      { name: 'Redis',      patterns: [/\bredis\b/i],                        weight: 4 },
      { name: 'Node.js',    patterns: [/\bnode\.?js\b/i],                    weight: 6 },
      { name: 'TypeScript', patterns: [/\btypescript\b/i],                   weight: 3 },
      { name: 'Python',     patterns: [/\bpython\b/i],                       weight: 6 },
      { name: 'REST APIs',  patterns: [/\brest(?:ful)?\s*apis?\b/i],         weight: 4 },
      { name: 'Webhooks',   patterns: [/\bwebhooks?\b/i],                    weight: 4 },
      { name: 'Docker',     patterns: [/\bdocker\b/i],                       weight: 4 },
      { name: 'Git',        patterns: [/\bgit\b/i, /\bgithub\b/i],           weight: 2 }
    ]
  },

  preferredLocations: [
    'india', 'apac',
    'bangalore', 'bengaluru', 'chennai', 'hyderabad', 'mumbai',
    'pune', 'delhi', 'noida', 'gurgaon', 'gurugram',
    'singapore', 'jakarta', 'kuala lumpur', 'sydney', 'melbourne', 'tokyo'
  ],

  // Remote is scored on its own axis (see weights.remote), not folded into
  // location. Set false if you'd rather not bias toward remote postings.
  preferRemote: true,

  /**
   * Scoring weights — must sum to 100.
   *
   *   role            does the title land in one of the 18 target role families?
   *   deliverability  \_ together these two are the "skill match" component (35)
   *   infrastructure  /
   *   companyPriority is this employer High / Medium / Low priority?
   *   experience      does the stated experience band fit yearsOfExperience?
   *   remote          remote posting (when preferRemote)
   *   location        posting sits in preferredLocations
   */
  weights: {
    role:            30,
    deliverability:  25,
    infrastructure:  10,
    companyPriority: 12,
    experience:       8,
    remote:           8,
    location:         7
  },

  // Fraction of each skill bucket's total weight a posting must mention to earn
  // full skill marks. No real job description lists all 19 deliverability skills,
  // so scoring against the full total buries even perfect matches. At 0.4,
  // covering ~40% of the weighted deliverability skills = a full skill match.
  skillSaturation: {
    deliverability: 0.4,
    infrastructure: 0.5
  },

  // Share of weights.companyPriority awarded per priority band. Untracked
  // companies score as `unknown` — not zero, since plenty of good email-infra
  // roles come from companies that aren't in the directory yet.
  companyPriorityScores: {
    High:    1.0,
    Medium:  0.6,
    Low:     0.25,
    unknown: 0.3
  },

  // Category-based adjustment applied after weighted scoring, clamped to 0..100.
  // Boosts jobs from directly-email employers, penalises adjacent SaaS/E-com.
  categoryAdjustments: {
    'Email Infrastructure':    +6,
    'Email Service Provider':  +5,
    'Deliverability Tools':    +5,
    'Email Validation':        +5,
    'Cold Email':              +4,
    'Cloud Messaging':         +3,
    'Customer Engagement':     +2,
    'Marketing Automation':    +2,
    'CRM':                     -2,
    'Email Security':           0,
    'SaaS':                    -4,
    'E-commerce':              -5
  },

  /**
   * Thresholds.
   *
   * minMatchScore is the default floor for the dashboard and GET /api/jobs.
   * It matches the lowest badged tier (Good Match, 70) — the app's whole point
   * is to surface 5-15 applications worth making per day, not hundreds of
   * near-misses. Override per request with ?minScore=0 to inspect everything.
   */
  minMatchScore:      70,
  autoApplyMinScore:  80,

  // Daily Apply Queue — the top N scoring, still-unapplied jobs.
  //
  // maxSize caps the day's list at 15; minSize is only a floor on what a caller
  // may *request* via ?limit, never a floor on what is shown. The queue is a
  // slice of whatever cleared minScore, so 4 qualifying jobs means a queue of 4 —
  // it is never padded with sub-threshold jobs to reach a target length.
  dailyQueue: {
    minSize:  5,
    maxSize:  15,
    minScore: 70
  },

  // Company categories eligible for auto-apply.
  autoApplyCategories: [
    'Email Infrastructure',
    'Email Service Provider',
    'Deliverability Tools',
    'Marketing Automation',
    'Cold Email',
    'Cloud Messaging',
    'Customer Engagement',
    'Email Validation'
  ]
};
