/**
 * Forward Deployed & AI Implementation profile: engineers who ship integrations
 * and AI features inside a customer's own systems. Scored on its own, next to
 * the email and backend profiles. The buckets keep the shared names:
 * `deliverability` is the core bucket, `infrastructure` the supporting one.
 */

module.exports = {
  id: 'fde-ai',
  label: 'FDE & AI Implementation',
  role: 'Forward Deployed Engineer',
  yearsOfExperience: 2,

  skills: {
    deliverability: [
      { name: 'APIs & integrations', patterns: [/\brest(?:ful)?[\s-]*apis?\b/i, /\bapi\s+(?:development|design|integrations?)\b/i, /\bintegrations?\b/i, /\bapis\b/i], weight: 14, critical: true },
      { name: 'LLMs',             patterns: [/\bllms?\b/i, /\bgen(?:erative)?\s*ai\b/i, /\bopenai\b/i, /\banthropic\b/i, /\bclaude\b/i, /\bgpt\b/i, /\blarge\s+language\s+models?\b/i], weight: 14 },
      { name: 'Python',           patterns: [/\bpython\b/i], weight: 12 },
      { name: 'TypeScript / Node.js', patterns: [/\btypescript\b/i, /\bnode\.?\s?js\b/i, /\bjavascript\b/i], weight: 12 },
      { name: 'Customer-facing',  patterns: [/\b(?:customer|client)[\s-]facing\b/i, /\bwork(?:ing)?\s+(?:directly|closely)\s+with\s+(?:customers|clients)\b/i, /\bonboarding\b/i, /\bimplementations?\b/i, /\bdeploy\w*\s+(?:to|for|with|at)\s+customers?\b/i], weight: 12 },
      { name: 'SQL',              patterns: [/\bsql\b/i, /\bpostgres(?:ql)?\b/i], weight: 10 },
      { name: 'AI agents',        patterns: [/\bagents?\b/i, /\bagentic\b/i, /\bmcp\b/i, /\bmodel\s+context\s+protocol\b/i], weight: 8 },
      { name: 'RAG',              patterns: [/\brag\b/i, /\bretrieval\b/i, /\bembeddings?\b/i, /\bvector\s+(?:db|database|store|search)\b/i], weight: 6 },
      { name: 'Webhooks',         patterns: [/\bwebhooks?\b/i], weight: 6 },
      { name: 'Data pipelines',   patterns: [/\b(?:data\s+)?pipelines?\b/i, /\betl\b/i], weight: 6 },
      { name: 'Prompt engineering', patterns: [/\bprompts?\b/i], weight: 5 },
      { name: 'FastAPI',          patterns: [/\bfastapi\b/i], weight: 4 }
    ],
    infrastructure: [
      { name: 'Debugging',        patterns: [/\bdebug\w*\b/i, /\btroubleshoot\w*\b/i], weight: 6 },
      { name: 'AWS',              patterns: [/\baws\b/i, /\bamazon\s+web\s+services\b/i, /\blambdas?\b/i], weight: 6 },
      { name: 'Docker',           patterns: [/\bdocker\b/i], weight: 5 },
      { name: 'Workflow automation', patterns: [/\b(?:workflow|process|business)\s+automations?\b/i, /\bn8n\b/i, /\bzapier\b/i], weight: 5 },
      { name: 'Kafka',            patterns: [/\bkafka\b/i], weight: 4 },
      { name: 'Snowflake',        patterns: [/\bsnowflake\b/i], weight: 3 },
      { name: 'CI/CD',            patterns: [/\bci\s*\/\s*cd\b/i], weight: 3 },
      { name: 'Git',              patterns: [/\bgit(?:hub)?\b/i], weight: 2 }
    ]
  },

  preferredLocations: require('./email-infrastructure').preferredLocations,
  preferRemote: true,

  /** Sums to 100. */
  weights: {
    role:            28,
    deliverability:  30,
    infrastructure:   9,
    companyPriority:  5,
    experience:      10,
    remote:           9,
    location:         9
  },
  skillSaturation: { deliverability: 0.4, infrastructure: 0.4 },
  companyPriorityScores: { High: 1.0, Medium: 0.8, Low: 0.5, unknown: 0.5 },

  categoryAdjustments: {},
  minMatchScore: 70
};
