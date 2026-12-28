/**
 * Job Intelligence Engine — configuration.
 *
 * All decisions (recommendation, readiness, study topics, summary language)
 * are driven from this file. The engine in src/services/intelligence.js is
 * dumb by design; changing a threshold or template here re-shapes behaviour
 * without a code change.
 *
 * Every threshold uses the same 0..100 match score the matcher produces.
 */

module.exports = {
  /**
   * Recommendation ladder — top-to-bottom, first match wins. Any rule may
   * add extra conditions on top of the score threshold.
   *   score:            minimum match_score
   *   minCritical:      minimum count of *critical* deliverability skills
   *                     matched (defined via profile.skills[*].critical)
   *   requireCategory:  set of allowed company_category values; ignored for a
   *                     profile that does not score the category
   *   forbidCategory:   set of company_category values that block this rung
   */
  recommendations: [
    { label: 'Apply Immediately', score: 90, minCritical: 2,
      requireCategory: ['Email Infrastructure', 'Email Service Provider', 'Deliverability Tools',
                        'Cold Email', 'Email Validation', 'Cloud Messaging'] },
    { label: 'Strong Match',      score: 80, minCritical: 1 },
    { label: 'Good Match',        score: 70 },
    { label: 'Consider Applying', score: 55 },
    { label: 'Low Priority',      score: 40,
      forbidCategory: ['SaaS', 'E-commerce'] },
    { label: 'Skip',              score: 0 }
  ],

  /**
   * Readiness ladder — describes how prepared the candidate is for the role
   * based on how many *critical* skills are covered.
   */
  readiness: [
    // "missingImportant" here means missing deliverability skills — not all
    // missing skills. The engine passes the deliverability-only count in.
    { label: 'Ready',             missingCritical: 0, maxMissingImportant: 8 },
    { label: 'Mostly Ready',      missingCritical: 1, maxMissingImportant: 12 },
    { label: 'Needs Preparation', missingCritical: 3 },
    { label: 'Not Suitable',      missingCritical: 999 }
  ],

  /**
   * Study-topic suggestions.
   *   • Any missing skill listed here gets its study-topic added to the
   *     "study these before applying" list on the report.
   *   • Falls back to the skill name itself when unmapped.
   */
  studyTopicMap: {
    'PowerMTA':         'PowerMTA administration and queue management',
    'KumoMTA':          'KumoMTA policy scripting (Lua) + queue tuning',
    'AWS SES':          'AWS SES production access, sending pools, event tracking',
    'SMTP':             'SMTP protocol internals + TLS/STARTTLS behaviour',
    'DKIM':             'DKIM key rotation + selector strategy',
    'DMARC':            'DMARC alignment + aggregate report parsing',
    'SPF':              'SPF record design + include chains',
    'BIMI':             'BIMI VMC certificate flow',
    'Email Warm-up':    'IP warm-up scheduling + sender reputation ramp-up',
    'IP Rotation':      'IP pool rotation strategies + affinity',
    'Traffic Shaping':  'Rate-limit tuning per receiving domain',
    'Bounce Processing':'ARF / VERP / bounce classification',
    'Feedback Loops':   'FBL onboarding for major mailbox providers',
    'Inbox Placement':  'Deliverability testing tools + inbox seed lists',
    'Kafka':            'Kafka consumer groups + partition assignment',
    'Snowflake':        'Snowflake warehousing + Snowpipe streaming',
    'AWS Lambda':       'Serverless event-driven functions',
    'PostgreSQL':       'Postgres performance + query tuning',
    'Redis':            'Redis data structures + persistence modes',
    'Grafana':          'Grafana dashboards + PromQL basics',
    'Prometheus':       'Prometheus metric types + alerting rules',
    'CloudWatch':       'CloudWatch metrics + log filters',
    'Terraform':        'Terraform state + module authoring'
  },

  /**
   * Extra "required technologies" the engine looks for beyond profile skills.
   * Detected in the description via case-insensitive word-boundary check.
   */
  requiredTechDetectors: [
    { name: 'Terraform',   pattern: /\bterraform\b/i },
    { name: 'Ansible',     pattern: /\bansible\b/i },
    { name: 'GraphQL',     pattern: /\bgraphql\b/i },
    { name: 'Kubernetes',  pattern: /\bkubernetes|k8s\b/i },
    { name: 'GCP',         pattern: /\bgcp|google\s+cloud\b/i },
    { name: 'Azure',       pattern: /\bazure\b/i },
    { name: 'BigQuery',    pattern: /\bbig\s*query\b/i },
    { name: 'Airflow',     pattern: /\bairflow\b/i },
    { name: 'Datadog',     pattern: /\bdatadog\b/i },
    { name: 'Splunk',      pattern: /\bsplunk\b/i }
  ],

  /**
   * Summary templates — variables in double-braces get replaced.
   * The engine picks the first template whose `pick` predicate returns true.
   */
  summaryTemplates: [
    {
      pick: (ctx) => ctx.score >= 80 && ctx.matchedDeliverability.length >= 3,
      template: 'This role focuses on {{deliverabilityTop}}. Strong overlap with your profile ({{matchedCount}} skills matched).'
    },
    {
      pick: (ctx) => ctx.score >= 65,
      template: '{{profileLabel}} role at {{company}}. {{matchedCount}} of your skills line up; the biggest gaps are {{topMissing}}.'
    },
    {
      pick: (ctx) => ctx.score >= 40,
      template: '{{profileLabel}} role at {{company}}, partial fit ({{matchedCount}} skills). Missing {{topMissing}}.'
    },
    {
      pick: () => true,
      template: 'Weak match at {{company}}. Only {{matchedCount}} skills overlap; likely not worth pursuing.'
    }
  ],

  /**
   * Company priority is displayed as-is; nothing computed here. But we tag a
   * boolean "highlight" so the UI can decorate High-priority companies.
   */
  highlightPriorities: ['High'],

  /**
   * The engine memoises its per-job report keyed on the fields listed here.
   * A change to any of these fields will bust the cache for that job.
   */
  cacheKeyFields: ['job_title', 'description', 'company_name', 'company_category', 'match_score']
};
