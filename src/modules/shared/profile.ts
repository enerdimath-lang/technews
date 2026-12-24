/**
 * Your profile. Job scoring, news tips and pitches all read from this file,
 * so edit it when your focus changes.
 */
export const MY_PROFILE = `Backend and integration engineer based in India (Hyderabad / Andhra Pradesh).
Core stack: Forward Deployed Engineering (FDE), Node.js and TypeScript, AI agents and LLM workflows,
KumoMTA and email infrastructure (deliverability, SMTP, DKIM/SPF/DMARC), technical SEO automation,
PostgreSQL, API integrations and signed webhooks. Also works in React/Next.js.
Open to full-time, freelance, contract and part-time work: remote, Hyderabad, India or global.
Prefers small teams (5-50 people) where the founder is reachable directly.`;

/**
 * The resume summary that pitches are written from. You can change it on the
 * Portfolio tab without touching code; this is only the starting text.
 */
export const DEFAULT_RESUME_SUMMARY = `Backend and integration engineer who builds multi-tenant TypeScript and PostgreSQL products end to end. I have built three systems covering telephony, payments, email delivery, SEO automation and LLM workflows, each behind tested vendor adapters. I am strongest where a product meets someone else's API: signed webhooks, idempotent retries, queue-backed workers, tenant isolation enforced in the database, and logs that explain a failure without leaking customer data. Based in India and open to Forward Deployed Engineer, AI Automation Engineer and Backend/Infrastructure Engineer roles.`;

/**
 * Job titles outside your focus. They lose points in keyword scoring unless the title
 * also names one of your skills, e.g. "Java / Node.js Developer".
 */
export const OFF_TARGET_TITLES =
  /(\.net\b|\bc#|\bc\+\+|\b(java|php|laravel|ruby|rails|golang|rust|scala|kotlin|swift|ios|android|salesforce|sap|(offensive|cyber|information|application|network|cloud)[- ]?security|security (engineer|analyst|researcher)|red team|penetration|embedded|firmware|hardware|mechanical|electrical|designer)\b)/i;

/** Used for keyword scoring when the LLM is unavailable and to pick which listings reach the LLM. */
export const SKILL_GROUPS: { name: string; weight: number; pattern: RegExp }[] = [
  { name: "AI Agents / RAG / MCP", weight: 20, pattern: /\b(ai agents?|agentic|rag|mcp|llms?|langchain|langgraph|openai|anthropic|claude|gen(erative )?ai|prompt engineer\w*|ai automation|ai engineer)\b/i },
  { name: "Forward Deployed Engineer", weight: 20, pattern: /\b(forward[- ]deployed|fde|solutions? engineer|implementation engineer|customer engineer)\b/i },
  { name: "Node.js", weight: 16, pattern: /\b(node(\.?js)?|express\.?js|nest\.?js)\b/i },
  { name: "React / Next.js", weight: 14, pattern: /\b(react(\.?js)?|next\.?js)\b/i },
  { name: "TypeScript / JavaScript", weight: 8, pattern: /\b(typescript|javascript)\b/i },
  { name: "Python / FastAPI", weight: 10, pattern: /\b(python|fastapi)\b/i },
  { name: "API Integrations / Webhooks", weight: 12, pattern: /\b(api integrations?|integrations? engineer|webhooks?|zapier|n8n|make\.com|rest apis?)\b/i },
  { name: "Email Infrastructure", weight: 14, pattern: /\b(email (infrastructure|deliverability|automation|marketing|platform|systems?|operations)|deliverability|smtp|kumomta|powermta|amazon ses|aws ses|dkim|dmarc|sendgrid|klaviyo|mailgun|postmark)\b/i },
  { name: "SEO / Growth Engineering", weight: 14, pattern: /\b(technical seo|seo|growth (engineer\w*|market\w*|hack\w*)|marketing automation|hubspot|google ads|conversion tracking)\b/i },
  { name: "Full-stack", weight: 8, pattern: /\b(full[- ]?stack|product engineer|founding engineer)\b/i },
];
