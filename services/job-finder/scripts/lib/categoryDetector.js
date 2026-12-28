/**
 * Keyword-based category detector for the Company Management CLI.
 *
 *   detectCategory({ name, website, careers }) → { category, categoryKey, confidence }
 *
 * Rules are ordered highest-confidence → lowest. First match wins. If nothing
 * matches, we return `uncategorized` — deliberately conservative, per spec:
 *   "If uncertain, place the company in: uncategorized. Never guess incorrectly."
 *
 * The detector never inspects the ATS response or the description of the
 * careers page — it works only on strings the user already supplied. That
 * keeps it fast, deterministic, and side-effect-free.
 */

const RULES = [
  // ── Highest signal: exact-purpose keywords ────────────────────────────────
  { key: 'emailValidation',    display: 'Email Validation',
    patterns: [/\bemail[\s-]?verif/i, /\bemail[\s-]?validat/i, /\bbounce[\s-]?check/i,
               /neverbounce/i, /zerobounce/i, /kickbox/i, /emailable/i, /debounce/i] },

  { key: 'coldEmail',          display: 'Cold Email',
    patterns: [/\bcold[\s-]?email/i, /\boutreach/i, /\bprospect(?:ing)?/i, /\blead[\s-]?gen/i,
               /instantly/i, /smartlead/i, /lemlist/i, /woodpecker/i, /mailshake/i, /snov/i,
               /apollo\.io/i, /salesloft/i, /reply\.io/i] },

  { key: 'esp',                display: 'Email Service Provider',
    patterns: [/\bsmtp\b/i, /\besp\b/i, /\bmail(?:gun|jet|trap)/i, /sendgrid/i, /sendinblue/i,
               /brevo/i, /postmark/i, /sparkpost/i, /resend/i, /zeptomail/i,
               /\btransactional\s+email/i, /\bemail\s+api/i, /\bemail\s+infrastructure/i,
               /\bemail\s+deliverability/i, /\bmta\b/i] },

  { key: 'cloudMessaging',     display: 'Cloud Messaging',
    patterns: [/\bcpaas\b/i, /\bomnichannel/i, /twilio/i, /vonage/i, /infobip/i, /plivo/i,
               /kaleyra/i, /bandwidth\.com/i, /sinch/i, /messagebird/i, /\bird\.com/i,
               /\bsms\s+api/i, /\bmessaging\s+platform/i] },

  { key: 'emailSecurity',      display: 'Email Security',
    patterns: [/\bemail[\s-]?security/i, /\banti[\s-]?phish/i, /\bphishing/i, /\banti[\s-]?spam/i,
               /proofpoint/i, /mimecast/i, /barracuda/i, /abnormal[\s-]?security/i] },

  { key: 'marketingAutomation',display: 'Marketing Automation',
    patterns: [/\bmarketing\s+automation/i, /\bemail\s+campaigns?/i, /\bomnichannel\s+marketing/i,
               /hubspot/i, /klaviyo/i, /braze/i, /iterable/i, /activecampaign/i,
               /customer\.io/i, /moengage/i, /clevertap/i, /marketo/i, /eloqua/i, /pardot/i] },

  { key: 'crm',                display: 'CRM',
    patterns: [/\bcrm\b/i, /\bsales\s+platform/i, /salesforce/i, /zoho/i, /freshworks/i,
               /pipedrive/i, /\bmicrosoft\s+dynamics/i] },

  { key: 'customerEngagement', display: 'Customer Engagement',
    patterns: [/\bcdp\b/i, /\bcustomer\s+data\s+platform/i, /\bcustomer\s+engagement/i,
               /segment/i, /tealium/i, /bloomreach/i, /insider/i, /amplitude/i] },

  { key: 'ecommerce',          display: 'E-commerce',
    patterns: [/\becommerce\b/i, /\be-commerce\b/i, /\bmerchant/i,
               /shopify/i, /bigcommerce/i, /woocommerce/i, /wix\.com/i, /squarespace/i,
               /automattic/i] },

  // ── Lowest confidence: catch-all SaaS for anything email-adjacent ─────────
  { key: 'saas',               display: 'SaaS',
    patterns: [/\bsaas\b/i, /\bproductivity/i, /\bcollaboration\s+software/i] }
];

const CATEGORY_KEY_TO_DISPLAY = Object.fromEntries(RULES.map(r => [r.key, r.display]));

function detectCategory({ name = '', website = '', careers = '' } = {}) {
  const blob = `${name} ${website} ${careers}`;
  for (const rule of RULES) {
    for (const p of rule.patterns) {
      if (p instanceof RegExp && p.test(blob)) {
        return { category: rule.display, categoryKey: rule.key, confidence: 'keyword' };
      }
    }
  }
  return { category: '', categoryKey: 'uncategorized', confidence: 'unknown' };
}

// Case-insensitive resolution: users type `--category=esp` or `--category="Email Service Provider"`.
function resolveCategoryInput(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (!s) return null;
  const lower = s.toLowerCase();
  // Try key match
  for (const rule of RULES) {
    if (rule.key.toLowerCase() === lower) return { key: rule.key, display: rule.display };
  }
  // Try display-name match
  for (const rule of RULES) {
    if (rule.display.toLowerCase() === lower) return { key: rule.key, display: rule.display };
  }
  return null;
}

module.exports = {
  detectCategory,
  resolveCategoryInput,
  CATEGORY_KEY_TO_DISPLAY,
  KNOWN_KEYS: RULES.map(r => r.key)
};
