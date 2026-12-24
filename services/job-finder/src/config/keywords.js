/**
 * Keyword configuration for Email Infrastructure & Deliverability jobs.
 * All keywords are matched case-insensitively via substring in the title
 * (or description, for the positive buckets used by scoring/analysis).
 */

// Titles that pass the "is this even an email-infra role?" gate.
const jobRoleKeywords = [
  // Core email infra
  'email infrastructure', 'email deliverability', 'deliverability',
  'email platform', 'smtp', 'kumomta', 'powermta',
  'email operations', 'messaging infrastructure', 'email reliability',
  'email systems', 'infrastructure automation',
  // Marketing / automation
  'marketing automation', 'crm automation',
  'email backend', 'email support', 'esp integration',
  'campaign infrastructure', 'email solutions',
  // Alternative titles
  'messaging engineer', 'mail server', 'email operations specialist',
  'campaign automation', 'email performance',
  'email engineer', 'email developer'
];

// Positive keyword buckets — surfaced via extractJobSignals() and used to
// boost scoring when they appear in the full description/requirements.
const criticalKeywords = [
  'kumomta', 'powermta', 'smtp',
  'email deliverability', 'deliverability',
  'inbox placement', 'warm-up', 'warmup',
  'traffic shaping', 'ip rotation',
  'dns', 'spf', 'dkim', 'dmarc', 'bimi', 'mx',
  'email authentication', 'bounce processing',
  'complaint handling', 'feedback loop',
  'smtp relay', 'email routing'
];

const infrastructureKeywords = [
  'aws ses', 'aws lambda', 'linux', 'bash', 'cron', 'kafka',
  'snowflake', 'postgresql', 'postgres', 'redis', 'rabbitmq'
];

const developmentKeywords = [
  'node.js', 'nodejs', 'python', 'rest api', 'webhooks', 'json', 'typescript'
];

const marketingKeywords = [
  'campaign automation', 'esp', 'crm',
  'marketing automation', 'customer engagement'
];

const monitoringKeywords = ['grafana', 'prometheus', 'cloudwatch'];

// Titles that EXCLUDE — too senior (rejected unless manually overridden).
const seniorLevelKeywords = [
  'senior', 'sr.', 'lead', 'principal', 'staff',
  'architect', 'manager', 'director', 'head', 'vp', 'chief'
];

// Titles that EXCLUDE — too junior / internship.
const excludeKeywords = [
  'intern', 'internship', 'fresher', 'trainee', 'apprentice', 'co-op', 'student'
];

// Titles that EXCLUDE — wrong domain (non-email, non-engineering).
const excludeTitleKeywords = [
  // Design
  'graphic designer', 'ui designer', 'ux designer', 'ui/ux designer', 'visual designer',
  // Marketing / content (non-engineering)
  'seo specialist', 'seo executive', 'seo analyst',
  'digital marketing executive', 'digital marketing manager',
  'content writer', 'copywriter',
  // People / commercial
  'hr manager', 'hr executive', 'recruiter', 'talent acquisition',
  'sales manager', 'sales executive', 'business development',
  'customer support', 'customer service', 'bpo',
  // Ops / entry
  'data entry',
  // QA / test
  'qa engineer', 'qa analyst', 'qa automation', 'quality assurance',
  'sdet', 'manual tester', 'automation tester', 'test engineer',
  // Mobile
  'android developer', 'android engineer',
  'flutter developer', 'flutter engineer',
  'react native',
  // Game
  'game developer', 'game designer', 'game engineer'
];

// Experience filter — 1..3 yrs acceptable, 2 preferred. Anything above maxYears
// (i.e. Senior 5+, Principal, Staff, Director, VP) is rejected via title +
// year-range checks in utils/filter.js.
const experienceConfig = {
  preferredYears: 2,
  minYears: 1,
  maxYears: 3
};

module.exports = {
  jobRoleKeywords,
  criticalKeywords,
  infrastructureKeywords,
  developmentKeywords,
  marketingKeywords,
  monitoringKeywords,
  seniorLevelKeywords,
  excludeKeywords,
  excludeTitleKeywords,
  experienceConfig
};
