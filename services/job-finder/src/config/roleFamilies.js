/**
 * Role families — the allow-list that defines what this app looks for.
 *
 * The app looks for Email Infrastructure and Backend & Automation roles, not for
 * every job. A job is only discoverable if its title (plus, for ambiguous
 * titles, its description) matches one of the families below. Everything else is ignored unless the caller explicitly opts in via
 * `?allRoles=1` / `ENABLE_EXTENDED_ROLES=1`.
 *
 * Each family:
 *   id          stable key (used in API responses + filters)
 *   label       display name — exactly as the user specified it
 *   weight      0..1 multiplier on the role component of the match score.
 *               1.0 = squarely the target role; lower = adjacent but wanted.
 *   patterns    title regexes. Any hit → family matches.
 *   context     OPTIONAL. When present, the title hit only counts if one of
 *               these also matches the title+description blob. This is what
 *               keeps "Backend Engineer" from swallowing the entire feed.
 *   exclude     OPTIONAL function. True for a title the family must not take.
 *
 * Adding a family: append here. matcher.js, filter.js and the dashboard all
 * read from this file — no code change needed.
 */

// ── Shared context detectors for the ambiguous "Backend Engineer (…)" families ──
const MESSAGING_CONTEXT = [
  /\bmessaging\b/i, /\bmessage\s+queue\b/i, /\bkafka\b/i, /\brabbitmq\b/i,
  /\bpub\/?sub\b/i, /\bevent[\s-]driven\b/i, /\bnotification\s+(?:service|platform|infrastructure)\b/i,
  /\bsms\b/i, /\bcpaas\b/i
];

const EMAIL_CONTEXT = [
  /\bemail\b/i, /\bsmtp\b/i, /\bmta\b/i, /\bdeliverability\b/i,
  /\bkumo\s*mta\b/i, /\bpower\s*mta\b/i, /\bses\b/i,
  /\bspf\b/i, /\bdkim\b/i, /\bdmarc\b/i, /\bmail\s*server\b/i
];

/**
 * The 18 role families this app hunts for. Order matters only for tie-breaks
 * when several families match — the highest `weight` wins, then first-listed.
 */
const ROLE_FAMILIES = [
  {
    id: 'email-infrastructure-engineer',
    label: 'Email Infrastructure Engineer',
    weight: 1.0,
    patterns: [
      /\bemail\s+infra(?:structure)?\b/i,
      /\bmail\s+infra(?:structure)?\b/i,
      /\binfrastructure\s+engineer\s*[-–(,]\s*email\b/i
    ]
  },
  {
    id: 'email-deliverability-engineer',
    label: 'Email Deliverability Engineer',
    weight: 1.0,
    patterns: [
      /\b(?:email\s+)?deliverability\s+(?:engineer|developer)\b/i,
      /\bdeliverability\s+(?:platform|infrastructure)\s+engineer\b/i
    ]
  },
  {
    id: 'deliverability-specialist',
    label: 'Deliverability Specialist',
    weight: 1.0,
    patterns: [
      /\b(?:email\s+)?deliverability\s+(?:specialist|consultant|analyst|manager|strategist|expert)\b/i,
      /\bdeliverability\b(?!\s+(?:engineer|developer))/i
    ]
  },
  {
    id: 'smtp-engineer',
    label: 'SMTP Engineer',
    weight: 1.0,
    patterns: [
      /\bsmtp\s+(?:engineer|developer|administrator|admin|specialist)\b/i,
      /\bsmtp\b/i,
      /\bmail\s*server\s+(?:engineer|administrator|admin)\b/i,
      /\bmta\s+(?:engineer|developer|administrator)\b/i
    ]
  },
  {
    id: 'email-platform-engineer',
    label: 'Email Platform Engineer',
    weight: 1.0,
    patterns: [
      /\bemail\s+platform\s+(?:engineer|developer)\b/i,
      /\bemail\s+platform\b/i,
      /\bsending\s+platform\s+engineer\b/i
    ]
  },
  {
    id: 'email-systems-engineer',
    label: 'Email Systems Engineer',
    weight: 1.0,
    patterns: [
      /\bemail\s+systems?\s+(?:engineer|administrator|admin|specialist)\b/i,
      /\bmessaging\s+systems?\s+engineer\b/i
    ]
  },
  {
    id: 'messaging-engineer',
    label: 'Messaging Engineer',
    weight: 0.95,
    patterns: [
      /\bmessaging\s+(?:engineer|developer)\b/i,
      /\bmessaging\s+infra(?:structure)?\b/i,
      /\bmessaging\s+platform\s+engineer\b/i
    ]
  },
  {
    id: 'email-operations-engineer',
    label: 'Email Operations Engineer',
    weight: 1.0,
    patterns: [
      /\bemail\s+operations?\s+(?:engineer|specialist|manager|analyst)\b/i,
      /\bemail\s+ops\b/i,
      /\bmail\s+operations?\s+engineer\b/i
    ]
  },
  {
    id: 'email-reliability-engineer',
    label: 'Email Reliability Engineer',
    weight: 1.0,
    patterns: [
      /\bemail\s+reliability\s+engineer\b/i,
      /\b(?:site\s+)?reliability\s+engineer\s*[-–(,]\s*(?:email|messaging)\b/i
    ]
  },
  {
    id: 'kumomta-engineer',
    label: 'KumoMTA Engineer',
    weight: 1.0,
    patterns: [/\bkumo\s*mta\b/i]
  },
  {
    id: 'powermta-engineer',
    label: 'PowerMTA Engineer',
    weight: 1.0,
    patterns: [/\bpower\s*mta\b/i]
  },
  {
    id: 'aws-ses-engineer',
    label: 'AWS SES Engineer',
    weight: 1.0,
    patterns: [
      /\b(?:aws|amazon)\s+ses\b/i,
      /\bsimple\s+email\s+service\b/i
    ]
  },
  {
    id: 'marketing-automation-engineer',
    label: 'Marketing Automation Engineer',
    weight: 0.85,
    patterns: [
      /\bmarketing\s+automation\s+(?:engineer|developer|architect)\b/i,
      /\bcampaign\s+(?:automation\s+)?engineer\b/i,
      /\bmartech\s+engineer\b/i
    ]
  },
  {
    id: 'marketing-automation-specialist',
    label: 'Marketing Automation Specialist',
    weight: 0.8,
    patterns: [
      /\bmarketing\s+automation\s+(?:specialist|manager|analyst|consultant)\b/i,
      /\bmarketing\s+automation\b/i,
      /\bemail\s+marketing\s+(?:specialist|manager|technologist)\b/i
    ]
  },
  {
    id: 'crm-engineer',
    label: 'CRM Engineer',
    weight: 0.8,
    patterns: [
      /\bcrm\s+(?:engineer|developer|architect|technologist)\b/i,
      /\bcrm\s+automation\b/i,
      /\blifecycle\s+(?:marketing\s+)?engineer\b/i
    ]
  },
  {
    id: 'backend-engineer-messaging',
    label: 'Backend Engineer (Messaging)',
    weight: 0.85,
    patterns: [
      /\bback[\s-]?end\s+(?:engineer|developer)\b/i,
      /\bsoftware\s+engineer\s*[-–(,]?\s*back[\s-]?end\b/i,
      /\bplatform\s+engineer\b/i
    ],
    context: MESSAGING_CONTEXT
  },
  {
    id: 'backend-engineer-email-systems',
    label: 'Backend Engineer (Email Systems)',
    weight: 0.9,
    patterns: [
      /\bback[\s-]?end\s+(?:engineer|developer)\b/i,
      /\bsoftware\s+engineer\s*[-–(,]?\s*back[\s-]?end\b/i,
      /\bplatform\s+engineer\b/i
    ],
    context: EMAIL_CONTEXT
  },
  {
    id: 'technical-email-specialist',
    label: 'Technical Email Specialist',
    weight: 0.9,
    patterns: [
      /\btechnical\s+email\s+(?:specialist|consultant|analyst)\b/i,
      /\bemail\s+(?:specialist|consultant|technologist|architect)\b/i,
      /\bemail\s+(?:engineer|developer)\b/i,
      /\besp\s+(?:integration\s+)?engineer\b/i,
      /\btechnical\s+support\s+engineer\s*[-–(,]\s*email\b/i
    ]
  }
];

/**
 * Families of the "Backend & Automation" profile (profiles/backend-automation.js).
 *
 * "Backend Engineer" covers every language, so a title that does not name the
 * stack needs Node.js or TypeScript in the posting, and a title that names
 * another stack is out. Only email and backend profiles see their own families.
 */
const NODE_CONTEXT = [/\bnode\.?\s?js\b/i, /\bnode\b(?=\s*[,/&)]|\s+(?:and|or)\b)/i, /\bnest\.?js\b/i, /\bexpress\.?\s?js\b/i, /\btypescript\b/i];
const AUTOMATION_CONTEXT = [...NODE_CONTEXT, /\bwebhooks?\b/i, /\bzoho\b/i, /\bzapier\b/i, /\bn8n\b/i, /\brest(?:ful)?\s*apis?\b/i, /\bapi\s+integrations?\b/i];
const OTHER_STACK = /(?<![\w.])(?:java|kotlin|scala|spring(?:\s*boot)?|python|django|php|laravel|ruby|rails|golang|go|rust|elixir|perl|c\+\+|c#|\.net|dot\s*net|salesforce|sap|abap|odoo|embedded|firmware)(?![\w+#])/i;
const NAMES_NODE = /\b(?:node|nest\.?js|express|typescript)\b/i;
const otherStack = title => OTHER_STACK.test(title) && !NAMES_NODE.test(title);
const TESTING_OR_MACHINES = /\b(?:qa|test(?:ing|er)?|sdet|quality|robot\w*|rpa|plc|scada|industrial|electrical|mechanical|controls?|manufacturing|building|home|hardware|field|network|security|sales)\b/i;

const BACKEND_ROLE_FAMILIES = [
  {
    id: 'data-engineer',
    label: 'Data Engineer',
    weight: 1.0,
    patterns: [
      /\bdata\s+(?:engineer|engineering)\b/i,
      /\betl\s+(?:engineer|developer|specialist)\b/i,
      /\bdata\s+pipeline\s+(?:engineer|developer)\b/i,
      /\banalytics?\s+engineer\b/i,
      /\bdata\s+platform\s+(?:engineer|developer)\b/i
    ]
  },
  {
    id: 'nodejs-developer',
    label: 'Node.js Developer',
    weight: 1.0,
    patterns: [/\bnode\.?\s?js\b/i, /\bnode\s+(?:back[\s-]?end\s+)?(?:engineer|developer)\b/i, /\b(?:nest|express)\.?js\b/i, /\btypescript\s+(?:back[\s-]?end\s+)?(?:engineer|developer)\b/i]
  },
  {
    id: 'backend-developer',
    label: 'Backend Engineer (Node.js)',
    weight: 1.0,
    patterns: [/\bback[\s-]?end\b.*\b(?:engineer|developer|programmer)\b/i, /\b(?:engineer|developer|sde)\b.*\bback[\s-]?end\b/i, /\bapi\s+(?:engineer|developer)\b/i],
    context: NODE_CONTEXT,
    exclude: otherStack
  },
  {
    id: 'automation-integration-engineer',
    label: 'Automation / Integration Engineer',
    weight: 1.0,
    patterns: [/\b(?:workflow\s+|process\s+|business\s+|ai\s+|marketing\s+)?automation\s+(?:engineer|developer|specialist)\b/i, /\bintegrations?\s+(?:engineer|developer|specialist)\b/i],
    context: AUTOMATION_CONTEXT,
    exclude: title => otherStack(title) || TESTING_OR_MACHINES.test(title)
  },
  {
    id: 'zoho-developer',
    label: 'Zoho Developer',
    weight: 1.0,
    patterns: [/\bzoho\b/i]
  },
  {
    id: 'software-engineer-node',
    label: 'Software Engineer (Node.js)',
    weight: 0.85,
    patterns: [/\bsoftware\s+(?:development\s+)?(?:engineer|developer)\b/i, /\bsde\b/i, /\bplatform\s+engineer\b/i],
    context: NODE_CONTEXT,
    exclude: title => otherStack(title) || /\b(?:front[\s-]?end|mobile|ios|android|embedded|machine\s+learning|ml|data|qa|test(?:ing)?|security|network)\b/i.test(title)
  },
  {
    id: 'full-stack-node',
    label: 'Full Stack Developer (Node.js)',
    weight: 0.8,
    patterns: [/\bfull[\s-]?stack\b/i, /\bmern\b/i],
    context: NODE_CONTEXT,
    exclude: otherStack
  }
];
/**
 * Families of the "FDE & AI Implementation" profile (profiles/fde-ai.js).
 *
 * "Forward Deployed Engineer" is specific enough to stand alone. "Solutions
 * Engineer" and "Implementation Engineer" also name pre-sales and ERP roll-out
 * jobs, so they need integration or AI work in the posting.
 */
const INTEGRATION_CONTEXT = [...AUTOMATION_CONTEXT, /\bapis?\b/i, /\bintegrations?\b/i, /\bpython\b/i, /\bsql\b/i, /\bllms?\b/i, /\bagents?\b/i];
const AI_CONTEXT = [/\bllms?\b/i, /\bgen(?:erative)?\s*ai\b/i, /\bopenai\b/i, /\banthropic\b/i, /\bagents?\b/i, /\brag\b/i, /\bprompts?\b/i];
const NOT_FDE = title => TESTING_OR_MACHINES.test(title) || /\b(?:pre[\s-]?sales|erp|sap|salesforce|oracle|workday|netsuite|payroll|cloud\s+infrastructure)\b/i.test(title);

const FDE_ROLE_FAMILIES = [
  {
    id: 'forward-deployed-engineer',
    label: 'Forward Deployed Engineer',
    weight: 1.0,
    patterns: [/\bforward[\s-]+deployed\b/i, /\bFDE\b/, /\bdeployed\s+(?:software\s+)?engineer\b/i, /\bdeployment\s+strategist\b/i]
  },
  {
    id: 'ai-implementation-engineer',
    label: 'AI Implementation Engineer',
    weight: 1.0,
    patterns: [/\b(?:ai|llm|gen\s?ai|agent\w*)\s+(?:implementation|solutions?|deployment|integrations?|automation|applications?)\s+(?:engineer|developer|specialist)\b/i, /\bapplied\s+ai\s+engineer\b/i],
    exclude: NOT_FDE
  },
  {
    id: 'ai-engineer',
    label: 'AI Engineer (applied)',
    weight: 0.9,
    patterns: [/\b(?:ai|llm|gen\s?ai)\s+(?:software\s+|product\s+|backend\s+)?(?:engineer|developer)\b/i],
    context: AI_CONTEXT,
    exclude: title => NOT_FDE(title) || /\b(?:research|scientist|ml\s+ops|hardware|compiler|chip)\b/i.test(title)
  },
  {
    id: 'solutions-engineer',
    label: 'Solutions Engineer',
    weight: 0.9,
    patterns: [/\b(?:technical\s+)?solutions?\s+(?:engineer|developer)\b/i, /\bcustomer\s+(?:success\s+)?engineer\b/i, /\bintegration\s+solutions?\s+engineer\b/i],
    context: INTEGRATION_CONTEXT,
    exclude: NOT_FDE
  },
  {
    id: 'implementation-engineer',
    label: 'Implementation Engineer',
    weight: 0.85,
    patterns: [/\b(?:technical\s+)?implementation\s+(?:engineer|developer|specialist)\b/i, /\bonboarding\s+engineer\b/i],
    context: INTEGRATION_CONTEXT,
    exclude: NOT_FDE
  }
];

/** Built-in families of every profile other than the email one, which also takes the custom roles. */
const PROFILE_FAMILIES = { 'backend-automation': BACKEND_ROLE_FAMILIES, 'fde-ai': FDE_ROLE_FAMILIES };
const OWNER = new Map(Object.entries(PROFILE_FAMILIES).flatMap(([p, list]) => list.map(f => [f.id, p])));

/**
 * Families outside the mandate of either profile. NEVER matched by default —
 * only when the caller passes `allRoles` / sets ENABLE_EXTENDED_ROLES=1.
 * They exist so the user can widen the net deliberately, not by accident.
 */
const EXTENDED_ROLE_FAMILIES = [
  { id: 'backend-engineer',    label: 'Backend Engineer (general)', weight: 0.5, patterns: [/\bback[\s-]?end\s+(?:engineer|developer)\b/i] },
  { id: 'devops-engineer',     label: 'DevOps Engineer',            weight: 0.5, patterns: [/\bdev\s*ops\s+engineer\b/i] },
  { id: 'sre',                 label: 'Site Reliability Engineer',  weight: 0.5, patterns: [/\bsite\s+reliability\s+engineer\b/i, /\bsre\b/i] },
  { id: 'infrastructure-engineer', label: 'Infrastructure Engineer', weight: 0.5, patterns: [/\binfrastructure\s+engineer\b/i] },
  { id: 'automation-engineer', label: 'Automation Engineer',        weight: 0.5, patterns: [/\bautomation\s+engineer\b/i] }
];

const EXTENDED_ENABLED_BY_ENV =
  process.env.ENABLE_EXTENDED_ROLES === '1' || process.env.ENABLE_EXTENDED_ROLES === 'true';

// Context detectors a dynamically-added role can opt into by name, so a custom
// "Backend Engineer (…)"-style role gets the same description-context guard the
// built-in ambiguous families use instead of swallowing the feed.
const CONTEXT_MAP = { email: EMAIL_CONTEXT, messaging: MESSAGING_CONTEXT };

/**
 * The families in play for a given request.
 *
 * Built-ins above, plus any roles managed at runtime through
 * src/config/roleStore.js (data/roles-overlay.json), minus any built-in the
 * user has disabled. With an empty overlay this returns exactly what it always
 * did — the 18 families, unchanged.
 *
 * A custom role only widens which *titles* are in scope. Scoring, the skill
 * buckets and the 70 threshold are untouched: matcher.js still decides whether
 * anything found this way is actually worth showing.
 */
function activeFamilies({ allRoles = EXTENDED_ENABLED_BY_ENV, profile = 'email-infrastructure' } = {}) {
  const own = PROFILE_FAMILIES[profile];
  const base = own ? [...own] : allRoles ? [...ROLE_FAMILIES, ...EXTENDED_ROLE_FAMILIES] : [...ROLE_FAMILIES];

  let store;
  try { store = require('./roleStore'); } catch { return base; }

  const off = store.disabledIds();
  const custom = [];
  const overridden = new Set();

  for (const role of store.listRoles()) {
    // Custom roles belong to the email profile; edited built-ins stay in theirs.
    if ((OWNER.get(role.id) ?? 'email-infrastructure') !== (own ? profile : 'email-infrastructure')) continue;
    if (role.enabled === false) { overridden.add(role.id); continue; }
    const compiled = store.compileRole(role, CONTEXT_MAP);
    if (!compiled) continue;
    const builtin = base.find(f => f.id === compiled.id);
    if (builtin) { compiled.context ??= builtin.context; compiled.exclude = builtin.exclude; }
    overridden.add(compiled.id);
    custom.push(compiled);
  }

  const kept = base.filter(f => !off.has(f.id) && !overridden.has(f.id));
  return [...kept, ...custom];
}

function familyHits(family, title, blob) {
  if (!family.patterns.some(p => p.test(title))) return false;
  if (family.exclude?.(title)) return false;
  if (family.context && !family.context.some(p => p.test(blob))) return false;
  return true;
}

/**
 * All families a job matches, strongest first.
 *
 * @param {string} title  job title
 * @param {string} blob   title + description + tags (context checks read this)
 * @param {{profile?: string}} opts  whose families to use; the email profile's by default
 * @returns {Array<{id,label,weight}>}
 */
function matchRoleFamilies(title = '', blob = '', opts = {}) {
  const t = String(title);
  const b = String(blob || title);
  return activeFamilies(opts)
    .filter(f => familyHits(f, t, b))
    .map(({ id, label, weight }) => ({ id, label, weight }))
    .sort((a, b2) => b2.weight - a.weight);
}

/** The single best family for a job, or null when the job is out of scope. */
function primaryRoleFamily(title = '', blob = '', opts = {}) {
  return matchRoleFamilies(title, blob, opts)[0] || null;
}

/** Gate used by utils/filter.js: is this job in scope for any active profile? */
function isTargetRole(title = '', blob = '', opts = {}) {
  const profiles = opts.profile ? [opts.profile] : require('./profile').active.map(p => p.id);
  return profiles.some(profile => matchRoleFamilies(title, blob, { ...opts, profile }).length > 0);
}

module.exports = {
  ROLE_FAMILIES,
  BACKEND_ROLE_FAMILIES,
  FDE_ROLE_FAMILIES,
  EXTENDED_ROLE_FAMILIES,
  activeFamilies,
  matchRoleFamilies,
  primaryRoleFamily,
  isTargetRole
};
