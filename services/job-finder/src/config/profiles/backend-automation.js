/**
 * Backend & Automation profile: Node.js / TypeScript services, event-driven
 * pipelines, integrations. Scored on its own, next to the email profile.
 *
 * Every profile fills the same two skill buckets. `deliverability` is the core
 * bucket and `infrastructure` the supporting one; the names come from the email
 * profile and the database columns.
 */

module.exports = {
  id: 'backend-automation',
  label: 'Backend & Automation',
  role: 'Backend & Automation Engineer',
  yearsOfExperience: 2,

  skills: {
    deliverability: [
      { name: 'Node.js',    patterns: [/\bnode\.?\s?js\b/i, /\bnode\b(?=\s*[,/&)]|\s+(?:and|or)\b)/i, /\bnest\.?js\b/i], weight: 20, critical: true },
      { name: 'TypeScript', patterns: [/\btypescript\b/i],                      weight: 12 },
      { name: 'Express.js', patterns: [/\bexpress\.?\s?js\b/i, /\bnode[^.]{0,30}\bexpress\b/i], weight: 8 },
      { name: 'PostgreSQL / SQL', patterns: [/\bpostgres(?:ql)?\b/i, /\bsql\b/i], weight: 14 },
      { name: 'ETL / data pipelines', patterns: [/\betl\b/i, /\bdata\s+(?:pipelines?|ingestion)\b/i], weight: 12 },
      { name: 'Python',    patterns: [/\bpython\b/i],                            weight: 10 },
      { name: 'API data ingestion', patterns: [/\b(?:api|apis|rest apis?)\b.{0,40}\b(?:data|ingest(?:ion)?|pipeline)\b/i, /\b(?:data|ingest(?:ion)?|pipeline)\b.{0,40}\b(?:api|apis|rest apis?)\b/i], weight: 10 },
      { name: 'Kafka',      patterns: [/\bkafka\b/i],                           weight: 12 },
      { name: 'REST APIs',  patterns: [/\brest(?:ful)?[\s-]*(?:apis?|services?|endpoints?)\b/i, /\bapi\s+(?:development|design|integrations?)\b/i], weight: 10, critical: true },
      { name: 'AWS Lambda', patterns: [/\blambdas?\b/i, /\bserverless\b/i],     weight: 10 },
      { name: 'Webhooks',   patterns: [/\bwebhooks?\b/i],                       weight: 8 },
      { name: 'Amazon S3',  patterns: [/\bs3\b/i],                              weight: 6 },
      { name: 'Snowflake',  patterns: [/\bsnowflake\b/i],                       weight: 10 },
      { name: 'Zoho CRM',   patterns: [/\bzoho\b/i],                            weight: 6 }
    ],
    infrastructure: [
      { name: 'AWS',            patterns: [/\baws\b/i, /\bamazon\s+web\s+services\b/i], weight: 6 },
      { name: 'Event-driven',   patterns: [/\bevent[\s-]driven\b/i, /\bmessage\s+(?:queues?|brokers?)\b/i, /\brabbitmq\b/i, /\bsqs\b/i], weight: 6 },
      { name: 'Microservices',  patterns: [/\bmicro[\s-]?services?\b/i],        weight: 5 },
      { name: 'Workflow automation', patterns: [/\b(?:workflow|process|business)\s+automations?\b/i, /\bn8n\b/i, /\bzapier\b/i], weight: 5 },
      { name: 'Automated reporting', patterns: [/\b(?:automated|automating|automation|scheduled)\s+(?:data\s+|analytics\s+)?reports?\b|\bautomated reporting\b/i], weight: 7 },
      { name: 'Docker',         patterns: [/\bdocker\b/i],                      weight: 5 },
      { name: 'JavaScript',     patterns: [/\bjavascript\b/i],                  weight: 4 },
      { name: 'CI/CD',          patterns: [/\bci\s*\/\s*cd\b/i],                weight: 3 },
      { name: 'Git',            patterns: [/\bgit(?:hub)?\b/i],                 weight: 2 }
    ]
  },

  preferredLocations: require('./email-infrastructure').preferredLocations,
  preferRemote: true,

  /**
   * Sums to 100. Skills weigh more than in the email profile because a backend
   * title says little by itself: the stack decides whether it fits.
   */
  weights: {
    role:            25,
    deliverability:  32,
    infrastructure:  10,
    companyPriority:  5,
    experience:      10,
    remote:           9,
    location:         9
  },
  skillSaturation: { deliverability: 0.45, infrastructure: 0.4 },
  companyPriorityScores: { High: 1.0, Medium: 0.8, Low: 0.5, unknown: 0.5 },

  // The employer's line of business says nothing about a backend role.
  categoryAdjustments: {},
  minMatchScore: 70
};
