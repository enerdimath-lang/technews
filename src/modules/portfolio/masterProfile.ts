import { z } from "zod";
import { PROJECTS, type ProjectKey } from "@/modules/portfolio/projects";
import { DEFAULT_RESUME_SUMMARY } from "@/modules/shared/profile";

/**
 * The master profile: the only facts a tailored resume may use. The resume builder reorders
 * and trims what is here and never writes a new line, so keep this to things you can back up.
 * It is edited on the Portfolio tab and stored in the database; this file is the starting text.
 */
const line = (max: number) => z.string().trim().max(max);
const bullets = z.array(line(260).min(1)).max(8).default([]);

export const masterProfileSchema = z.object({
  name: line(80).default(""),
  /** Leave empty to let each resume use the title that suits the role. */
  headline: line(120).default(""),
  email: line(120).default(""),
  phone: line(40).default(""),
  location: line(80).default(""),
  /** Web links only: they are shown as clickable links on the public portfolio page. */
  links: z.array(z.object({ label: line(30).min(1), url: z.url().max(300).regex(/^https?:\/\//i, "A link must start with https://") })).max(6).default([]),
  summary: line(900).default(""),
  skills: z.array(z.object({ group: line(40).min(1), items: z.array(line(40).min(1)).min(1).max(20) })).max(10).default([]),
  projects: z.array(z.object({ name: line(80).min(1), tagline: line(160).default(""), stack: z.array(line(40).min(1)).max(12).default([]), url: line(300).default(""), bullets })).max(8).default([]),
  experience: z.array(z.object({ title: line(80).min(1), company: line(80).default(""), period: line(40).default(""), bullets })).max(8).default([]),
  education: z.array(z.object({ school: line(100).min(1), degree: line(100).default(""), year: line(20).default("") })).max(4).default([]),
});
export type MasterProfile = z.infer<typeof masterProfileSchema>;

/** The first resume line of each project, in the same words as its `proof` in projects.ts. */
const BUILT: Record<ProjectKey, string> = {
  quotering: "Built end to end in TypeScript and PostgreSQL, with 7 vendor integrations (Twilio, Stripe, Google Calendar, Claude and others) behind tested adapters and webhooks that are safe to replay.",
  "mobius-mailer": "Built a self-hosted email platform and KumoMTA control plane with one send pipeline for every message, a PostgreSQL job queue and idempotent delivery events across 7 mail adapters.",
  "seo-platform": "Built a platform that crawls, audits and re-audits many websites, with Search Console, GA4, Shopify and WordPress integrations and human approval before any change to a live site.",
};

export const DEFAULT_MASTER_PROFILE: MasterProfile = {
  name: "",
  headline: "",
  email: "",
  phone: "",
  location: "Hyderabad, India (remote)",
  links: [],
  summary: DEFAULT_RESUME_SUMMARY,
  skills: [
    { group: "Languages", items: ["TypeScript", "JavaScript", "Node.js", "Python", "SQL"] },
    { group: "Backend and data", items: ["PostgreSQL", "Fastify", "NestJS", "Express", "ETL / data pipelines", "Snowflake", "job queues"] },
    { group: "Frontend", items: ["React", "Next.js"] },
    { group: "AI and automation", items: ["LLM workflows", "AI agents", "Claude", "n8n"] },
    { group: "Integrations", items: ["REST APIs", "signed webhooks", "Twilio", "Stripe", "Search Console", "GA4", "Shopify", "WordPress"] },
    { group: "Email infrastructure", items: ["KumoMTA", "SMTP", "DKIM / SPF / DMARC", "deliverability", "SendGrid"] },
    { group: "SEO", items: ["technical SEO automation", "crawl audits"] },
  ],
  projects: [
    ...PROJECTS.map((p) => ({ name: p.name, tagline: p.tagline, stack: p.stack, url: p.defaultRepoUrl ?? "", bullets: [BUILT[p.key], ...p.demoPoints] })),
    {
      name: "n8n Job Copilot",
      tagline: "An outreach engine: n8n collects companies and sends email, the app drafts, schedules and tracks it.",
      stack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL", "n8n"],
      url: "",
      bullets: [
        "Four n8n workflows collect companies, find founders, send each email in the company's local morning and stop follow-ups when a reply arrives.",
        "Every due email is claimed before it is sent, so two overlapping runs cannot send it twice.",
        "Drafts are checked against fixed rules (40 to 65 words, no stock phrases) before they reach the approval queue.",
      ],
    },
  ],
  experience: [],
  education: [],
};

/** A saved profile, or null when what is stored no longer fits the shape. */
export const parseMasterProfile = (value: unknown): MasterProfile | null => {
  const parsed = masterProfileSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
