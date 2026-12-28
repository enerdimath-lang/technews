/**
 * The three projects shown on the Portfolio tab and quoted in pitches.
 * Every line here must be something you can show in the repository: pitches
 * copy `proof` word for word, so do not add customers, revenue or traffic.
 */
export type ProjectKey = "quotering" | "mobius-mailer" | "seo-platform";

export type Project = {
  key: ProjectKey;
  name: string;
  tagline: string;
  stack: string[];
  /** One sentence that finishes "Relevant proof: ...". */
  proof: string;
  /** What to point at while you share your screen. */
  demoPoints: string[];
  /** Used until you save your own link on the Portfolio tab. */
  defaultRepoUrl: string | null;
  /** Listings that mention these words are pitched with this project. */
  matches: RegExp;
};

export const PROJECTS: Project[] = [
  {
    key: "quotering",
    name: "QuoteRing",
    tagline: "Missed-call recovery and quoting for home-service contractors.",
    stack: ["TypeScript", "Fastify", "React 19", "PostgreSQL", "pg-boss", "Twilio", "Stripe", "Claude"],
    proof: "QuoteRing, a missed-call recovery and quoting product I built in TypeScript and PostgreSQL, with 7 vendor integrations (Twilio, Stripe, Google Calendar, Claude and others) behind tested adapters and webhooks that are safe to replay",
    demoPoints: [
      "Tenant isolation in three layers, ending in PostgreSQL row-level security.",
      "A webhook arriving twice: signature check, unique event id, job queued in the same transaction.",
      "The LLM only describes: pricing and booking are fixed rules in code.",
    ],
    defaultRepoUrl: "https://github.com/enerdimath-lang/quotering",
    matches: /\b(forward[- ]deployed|fde|solutions? engineer|implementation|integrations?|webhooks?|twilio|stripe|telephony|sms|voice|ai agents?|agentic|llms?|claude|openai|node(\.?js)?|typescript|fastify|postgres\w*|full[- ]?stack|react)\b/i,
  },
  {
    key: "mobius-mailer",
    name: "Mobius Mailer",
    tagline: "A self-hosted email platform and KumoMTA control plane.",
    stack: ["TypeScript", "NestJS", "PostgreSQL", "React", "KumoMTA", "SendGrid", "Stripe"],
    proof: "Mobius Mailer, a self-hosted email platform and KumoMTA control plane I built, with one send pipeline for every message, a PostgreSQL job queue and idempotent delivery events across 7 mail adapters",
    demoPoints: [
      "One send pipeline: suppression fails closed, routing fails open.",
      "The PostgreSQL job queue (SKIP LOCKED, leases, dead letters) with no Redis.",
      "A hard bounce from KumoMTA becoming a global suppression.",
    ],
    defaultRepoUrl: "https://github.com/enerdimath-lang/mobius-mailer",
    matches: /\b(e-?mail|deliverability|smtp|kumomta|powermta|mta|ses|sendgrid|mailgun|postmark|dkim|dmarc|spf|newsletter|esp|inbox|bounces?)\b/i,
  },
  {
    key: "seo-platform",
    name: "SEO Automation Platform",
    tagline: "Repeatable SEO work for many websites on a multi-tenant platform.",
    stack: ["TypeScript", "Express", "TypeORM", "PostgreSQL", "React", "Search Console", "GA4", "Shopify"],
    proof: "an SEO automation platform I built that crawls, audits and re-audits many websites, with Search Console, GA4, Shopify and WordPress integrations and human approval before any change to a live site",
    demoPoints: [
      "Crawl, audit, fix, re-audit: an issue is fixed only when a new crawl no longer finds it.",
      "Vendor adapters with shared retry rules, and calls that create things never retried blindly.",
      "Auto-approve is off by default and limited to low-risk text changes.",
    ],
    defaultRepoUrl: null,
    matches: /\b(seo|search console|ga4|analytics|crawl\w*|schema markup|structured data|content marketing|growth|wordpress|shopify|ahrefs|semrush|backlinks?|keywords?|etl|data pipelines?|data ingestion|snowflake|postgres(?:ql)?|sql|automated reporting)\b/i,
  },
];

/**
 * What each project leads with when you write to a company in that domain without a listing.
 * Same rule as `proof`: only what the repositories show.
 */
export const PROJECT_LEADS: Record<ProjectKey, { pitch: string; note: string }> = {
  quotering: {
    pitch: "QuoteRing, a product I built end to end and own across systems: 7 vendor APIs behind tested adapters, replay-safe webhooks, queue-backed workers and the ETL between them, in TypeScript and PostgreSQL",
    note: "I built QuoteRing end to end and own multi-system API and ETL integrations in TypeScript and PostgreSQL",
  },
  "mobius-mailer": {
    pitch: "Mobius Mailer, a self-hosted email platform and KumoMTA control plane I built: SMTP sending, IP warmup campaigns, bounce handling and suppression that fail closed, and DNS, DKIM and DMARC checks",
    note: "I built Mobius Mailer on KumoMTA: SMTP sending, IP warmup, fail-closed bounce suppression and DNS/DMARC checks",
  },
  "seo-platform": {
    pitch: "a 56-module technical SEO automation platform I built: Search Console and GA4 data pipelines, crawl audits and re-audits, and human approval before any change to a live site",
    note: "I built a 56-module technical SEO automation platform: GSC/GA4 pipelines, crawl audits and human-in-the-loop approvals",
  },
};
export const projectByKey = (key: ProjectKey) => PROJECTS.find((p) => p.key === key)!;

/** The project whose words appear most in a listing. QuoteRing is the general-purpose answer. */
export function pickProject(text: string): Project {
  const hits = (p: Project) => (text.match(new RegExp(p.matches.source, "gi")) ?? []).length;
  const [quotering, mailer, seo] = PROJECTS as [Project, Project, Project];
  // Email and SEO words are specific, so either one beats the broad QuoteRing list when it leads its rival.
  const mail = hits(mailer);
  const search = hits(seo);
  if (mail > 0 && mail >= search) return mailer;
  if (search > 0) return seo;
  return quotering;
}
