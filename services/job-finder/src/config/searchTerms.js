/**
 * Search terms for the job sources that genuinely support keyword search: the
 * email terms, then the Backend & Automation terms.
 *
 * This file is SOURCE-LEVEL configuration only. It has nothing to do with
 * scoring: the matching engine reads src/config/profile.js + roleFamilies.js and
 * is untouched by anything here. These strings are only ever handed to a remote
 * API's own search parameter.
 *
 * Which sources actually read this (verified against the live APIs, not docs):
 *   • Jobicy      → `tag`     query param   (services/jobicy.js)
 *   • LinkedIn    → `keywords` query param  (services/linkedin.js)
 *
 * Sources whose APIs have NO working search parameter (Remotive, Arbeitnow,
 * Himalayas, WeWorkRemotely, HasJob, HackerNews) do not
 * import this file — their fetchers are left as they were.
 */

/**
 * Full vocabulary, ordered most-specific first. Multi-word phrases go to
 * sources that handle phrases; SEARCH_TERMS_COMPACT below is the short list for
 * sources that are rate-limited or that fan out one HTTP request per term.
 */
const SEARCH_TERMS = [
  'email infrastructure',
  'email deliverability',
  'deliverability engineer',
  'deliverability specialist',
  'smtp engineer',
  'email platform',
  'email systems',
  'messaging engineer',
  'email operations',
  'email reliability',
  'kumomta',
  'powermta',
  'aws ses',
  'smtp',
  'mta',
  'dkim',
  'spf',
  'dmarc',
  'inbox placement',
  'email platform engineer',
  'backend engineer email',
  'marketing automation engineer'
];

/**
 * Compact list for sources that issue one request per term (LinkedIn).
 * Chosen for recall-per-request: each entry pulls a distinct
 * slice of the target role families rather than re-fetching the same postings.
 */
const SEARCH_TERMS_COMPACT = [
  'email deliverability',
  'email infrastructure',
  'deliverability engineer',
  'smtp engineer',
  'email platform engineer',
  'email systems engineer',
  'messaging engineer',
  'email operations',
  'marketing automation engineer',
  'powermta'
];

/**
 * Single-token / high-precision terms for Jobicy's `tag` parameter. Verified
 * behaviour: precise tokens filter correctly (tag=smtp → 0, tag=deliverability
 * → 1), while long phrases fall back to a broad OR match. Both are safe — the
 * role-family gate downstream drops anything off-target — but ordering the
 * precise ones first keeps the fetch cheap.
 */
const SEARCH_TERMS_TAGS = [
  'deliverability',
  'smtp',
  'mta',
  'dkim',
  'dmarc',
  'spf',
  'kumomta',
  'powermta',
  'email deliverability',
  'email infrastructure',
  'email platform',
  'email operations',
  'email marketing',
  'marketing automation'
];

const BACKEND_TERMS_COMPACT = [
  'node.js developer',
  'backend engineer node.js',
  'typescript backend',
  'api integration engineer',
  'zoho developer'
];
const BACKEND_TERMS_TAGS = ['node.js', 'typescript', 'kafka', 'backend', 'automation'];

const FDE_TERMS_COMPACT = ['forward deployed engineer', 'ai implementation engineer', 'solutions engineer', 'ai automation engineer'];
const FDE_TERMS_TAGS = ['ai', 'llm', 'solutions engineer'];

const DATA_ENGINEERING_TERMS = [
  'Data Engineer',
  'ETL Engineer',
  'Data Pipeline Engineer',
  'Analytics Engineer',
  'Snowflake',
  'SQL ETL',
  'Python Data Pipeline'
];

module.exports = {
  DATA_ENGINEERING_TERMS,
  FDE_TERMS_COMPACT,
  FDE_TERMS_TAGS,
  BACKEND_TERMS_COMPACT,
  BACKEND_TERMS_TAGS,
  SEARCH_TERMS,
  SEARCH_TERMS_COMPACT,
  SEARCH_TERMS_TAGS
};
