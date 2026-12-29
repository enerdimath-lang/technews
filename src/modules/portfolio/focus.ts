import type { ProjectKey } from "@/modules/portfolio/projects";

/**
 * The five ways the portfolio and the resume can be angled. `?focus=fde` on the portfolio page
 * puts the matching headline and projects first. Every line must be something the repositories
 * show: no customers, revenue or years.
 */
export const FOCUS = {
  fde: {
    label: "Forward Deployed",
    resumeTitle: "Forward Deployed / Integration Engineer",
    headline: "Forward Deployed Engineer: I connect a product to the systems its customers already use.",
    intro: "Signed webhooks, retries that are safe to repeat, and vendor adapters with tests. QuoteRing shows all three across 7 vendors.",
    projects: ["quotering", "seo-platform", "mobius-mailer"],
    wins: /\b(integrat\w*|webhooks?|api|vendor|adapter|customer|onboard\w*|migrat\w*|twilio|stripe)\b/i,
  },
  ai: {
    label: "AI Automation",
    resumeTitle: "AI Automation Engineer",
    headline: "AI Automation Engineer: LLM steps inside workflows that still follow fixed rules.",
    intro: "In QuoteRing the model only describes the job. Pricing and booking are rules in code, so a wrong answer cannot cost money.",
    projects: ["quotering", "seo-platform", "mobius-mailer"],
    wins: /\b(ai|llms?|agents?|automat\w*|n8n|claude|openai|prompt\w*|workflow\w*)\b/i,
  },
  fullstack: {
    label: "Full-Stack",
    resumeTitle: "Full-Stack Engineer (Node.js, TypeScript, React)",
    headline: "Full-Stack Engineer: TypeScript, Node.js, React and PostgreSQL, from the database to the screen.",
    intro: "Three multi-tenant products built end to end, each with a job queue, tested adapters and tenant isolation in the database.",
    projects: ["quotering", "mobius-mailer", "seo-platform"],
    wins: /\b(react|next\.?js|node(\.?js)?|typescript|postgres\w*|frontend|backend|full[- ]?stack|ui|database|queue)\b/i,
  },
  seo: {
    label: "SEO Automation",
    resumeTitle: "SEO Automation / Growth Engineer",
    headline: "SEO Automation Engineer: crawl, audit, fix and re-audit, across many websites.",
    intro: "My SEO platform pulls Search Console and GA4 data, finds issues in a crawl, and marks one fixed only when a new crawl no longer finds it.",
    projects: ["seo-platform", "quotering", "mobius-mailer"],
    wins: /\b(seo|search console|gsc|ga4|crawl\w*|audit\w*|ranking|organic|shopify|wordpress|content)\b/i,
  },
  email: {
    label: "Email Infrastructure",
    resumeTitle: "Email Infrastructure Engineer",
    headline: "Email Infrastructure Engineer: sending pipelines on KumoMTA that fail safely.",
    intro: "Mobius Mailer sends every message through one pipeline. Suppression fails closed, routing fails open, and a hard bounce becomes a global suppression.",
    projects: ["mobius-mailer", "seo-platform", "quotering"],
    wins: /\b(e-?mail|deliverability|smtp|kumomta|dkim|dmarc|spf|bounces?|suppression|warm-?up|inbox)\b/i,
  },
} as const satisfies Record<string, { label: string; resumeTitle: string; headline: string; intro: string; projects: readonly ProjectKey[]; wins: RegExp }>;

export type FocusKey = keyof typeof FOCUS;
export const FOCUS_KEYS = Object.keys(FOCUS) as [FocusKey, ...FocusKey[]];

/** The focus named in a `?focus=` value, or null for anything else. */
export const parseFocus = (value: string | string[] | undefined | null): FocusKey | null => FOCUS_KEYS.find((k) => k === (typeof value === "string" ? value.trim().toLowerCase() : "")) ?? null;

const SIGNALS: [FocusKey, RegExp][] = [
  ["email", /\b(e-?mail (infrastructure|deliverability|platform|systems?|operations)|deliverability|smtp|kumomta|powermta|mta|dkim|dmarc)\b/gi],
  ["seo", /\b(seo|search console|growth engineer\w*|organic (search|traffic)|content marketing)\b/gi],
  ["fde", /\b(forward[- ]deployed|fde|solutions? engineer\w*|implementation engineer\w*|customer engineer\w*|integrations? engineer\w*|deployment engineer\w*)\b/gi],
  ["ai", /\b(ai|llms?|agents?|agentic|rag|gen(erative )?ai|machine learning|automation engineer\w*|prompt\w*)\b/gi],
];

/**
 * Which angle suits a role. The title decides when it names one; otherwise the description's
 * most frequent signal does. Full-stack is the answer when nothing specific is named.
 */
export function detectFocus(roleTitle: string, description = ""): FocusKey {
  const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length;
  const inTitle = SIGNALS.find(([, pattern]) => count(roleTitle, pattern) > 0);
  if (inTitle) return inTitle[0];
  const best = SIGNALS.map(([key, pattern]) => ({ key, hits: count(description, pattern) })).sort((a, b) => b.hits - a.hits)[0]!;
  // One passing mention of "AI" in a long description is not a specialty.
  return best.hits >= 2 ? best.key : "fullstack";
}

/**
 * The public portfolio link for one focus, e.g. "https://me.dev/p?focus=fde". Null when
 * PORTFOLIO_PUBLIC_URL is not set, so no email ever carries a link nobody can open.
 */
export function portfolioUrl(focus: FocusKey, base: string | undefined | null = process.env.PORTFOLIO_PUBLIC_URL): string | null {
  try {
    const url = new URL((base ?? "").trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.searchParams.set("focus", focus);
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** True when PORTFOLIO_PUBLIC_URL points at this app's own public page, /p. Only then is that page served. */
export function publicPageEnabled(base: string | undefined | null = process.env.PORTFOLIO_PUBLIC_URL) {
  try {
    return new URL((base ?? "").trim()).pathname.replace(/\/+$/, "") === "/p";
  } catch {
    return false;
  }
}
