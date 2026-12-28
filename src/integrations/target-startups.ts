import type { Prisma } from "@/generated/prisma/client";
import { companyDomain } from "@/modules/opportunities/lookup";
import type { ProjectKey } from "@/modules/portfolio/projects";

/**
 * A curated directory of companies whose product is close to one of the three
 * things you build. They are not job listings: each row links to the company's
 * careers page, and the pitch written for it is a speculative introduction.
 *
 * - `fitScore` is a hand-set estimate of domain overlap (82 to 98), not the
 *   output of the fit scorer that ranks real listings.
 * - `contactEmail` stays null unless a careers or talent address has been
 *   confirmed on the company's own site. Never guess one.
 * - `region` is where the company is based; most also hire remotely.
 * - `careersUrl` was checked on 28 Dec 2026. KumoMTA, Refold AI, Portkey, Smartlead,
 *   Surfer SEO and Halon had no careers page that could be confirmed, so theirs is the
 *   company site.
 */
export const TARGET_SOURCE = "Target company";

export const TARGET_TRACKS = {
  fde: { label: "FDE / AI", pill: "FDE & AI", project: "quotering" },
  email: { label: "Email / KumoMTA", pill: "Email & KumoMTA", project: "mobius-mailer" },
  seo: { label: "SEO / Growth", pill: "SEO & Growth", project: "seo-platform" },
} as const satisfies Record<string, { label: string; pill: string; project: ProjectKey }>;
export type TargetTrack = keyof typeof TARGET_TRACKS;
export const TARGET_TRACK_KEYS = Object.keys(TARGET_TRACKS) as [TargetTrack, ...TargetTrack[]];

export type TargetCompany = {
  company: string;
  track: TargetTrack;
  region: string;
  domainFocus: string;
  targetRoles: string[];
  careersUrl: string;
  /** The company's own site, for the Hunter and website lookups. */
  domain: string;
  contactEmail: string | null;
  fitScore: number;
};

type Row = [company: string, region: string, domainFocus: string, careersUrl: string, fitScore: number, targetRoles?: string[]];

const FDE_ROLES = ["Forward Deployed Engineer", "Solutions Engineer", "Integration Engineer"];
const DATA_ROLES = ["Data Engineer", "Solutions Engineer", "Integration Engineer"];
const EMAIL_ROLES = ["Email Deliverability Engineer", "Email Infrastructure Engineer", "Solutions Engineer"];
const SEO_ROLES = ["Technical SEO Engineer", "Solutions Engineer", "Backend Engineer (integrations)"];

const FDE: Row[] = [
  ["Sierra", "US", "AI customer-service agents deployed with enterprise clients", "https://sierra.ai/careers", 96],
  ["Glean", "US / India", "enterprise AI search and assistants over company data", "https://www.glean.com/careers", 94],
  ["Harvey", "US", "AI for legal and professional-services teams", "https://www.harvey.ai/careers", 90],
  ["Cohere", "Canada / Global", "enterprise LLMs, retrieval and private deployments", "https://cohere.com/careers", 92],
  ["LangChain", "US", "agent frameworks, LangGraph and LangSmith", "https://www.langchain.com/careers", 95],
  ["Relevance AI", "Australia", "a platform for building teams of AI agents", "https://relevanceai.com/careers", 93],
  ["Clay", "US", "data enrichment and go-to-market automation", "https://www.clay.com/careers", 90],
  ["PostHog", "Global Remote", "product analytics and data tooling for engineers", "https://posthog.com/careers", 89, DATA_ROLES],
  ["Supabase", "Global Remote", "a PostgreSQL development platform", "https://supabase.com/careers", 90, ["Solutions Engineer", "Support Engineer", "Backend Engineer"]],
  ["Retool", "US", "internal tools and AI workflows on company data", "https://retool.com/careers", 91],
  ["Vercel", "US / Global Remote", "the frontend cloud and AI SDK", "https://vercel.com/careers", 86, ["Solutions Engineer", "Customer Success Engineer", "Forward Deployed Engineer"]],
  ["Linear", "US / Europe Remote", "issue tracking and product development tooling", "https://linear.app/careers", 82, ["Product Engineer", "Solutions Engineer"]],
  ["Dust", "Europe", "custom AI agents connected to company knowledge", "https://jobs.ashbyhq.com/dust", 93],
  ["n8n", "Europe / Remote", "workflow automation with AI agents", "https://n8n.io/careers", 95],
  ["Zapier", "Global Remote", "workflow automation across thousands of APIs", "https://zapier.com/jobs", 92],
  ["Refold AI", "US / India", "AI agents for enterprise and ERP integrations", "https://www.refold.ai/", 97],
  ["Composio", "US / India", "tool and integration infrastructure for AI agents", "https://jobs.ashbyhq.com/composio", 96],
  ["Portkey", "India / US", "an AI gateway, guardrails and LLM observability", "https://portkey.ai/", 94],
  ["Arize AI", "US", "LLM observability and evaluation", "https://arize.com/careers", 90],
  ["Langfuse", "Europe", "open-source LLM tracing and evaluation", "https://langfuse.com/careers", 91],
  ["Braintrust", "US", "evals and observability for AI products", "https://www.braintrust.dev/careers", 90],
  ["Anthropic", "US / Global", "Claude and applied AI work with enterprise customers", "https://www.anthropic.com/careers", 88, ["Forward Deployed Engineer", "Applied AI Engineer", "Solutions Architect"]],
  ["Databricks", "US / India", "the data and AI lakehouse platform", "https://www.databricks.com/company/careers", 87, DATA_ROLES],
  ["Airbyte", "US / Remote", "open-source data integration and ELT connectors", "https://airbyte.com/company/careers", 92, DATA_ROLES],
  ["Fivetran", "US / India", "managed data pipelines and connectors", "https://www.fivetran.com/careers", 90, DATA_ROLES],
];

const EMAIL: Row[] = [
  ["KumoMTA (KumoCorp)", "US / Remote", "the open-source high-volume MTA", "https://kumomta.com/", 98],
  ["Resend", "US / Remote", "an email API for developers", "https://resend.com/careers", 95],
  ["Loops", "US / Remote", "email for SaaS: marketing and transactional in one", "https://loops.so/careers", 92],
  ["Postmark (ActiveCampaign)", "US / Remote", "transactional email delivery", "https://www.activecampaign.com/careers", 93],
  ["Customer.io", "Global Remote", "messaging automation across email, push and SMS", "https://customer.io/careers", 93],
  ["Braze", "US / Global", "customer engagement and cross-channel messaging", "https://www.braze.com/company/careers", 90],
  ["Brevo", "Europe", "email marketing, transactional email and CRM", "https://www.brevo.com/careers/", 90],
  ["Mailgun (Sinch)", "US / Europe", "email API and deliverability tools", "https://www.group.sinch.com/careers/", 94],
  ["SendGrid (Twilio)", "US / Global", "email API and marketing campaigns", "https://jobs.twilio.com/careers", 92],
  ["Klaviyo", "US / UK", "marketing automation for commerce", "https://www.klaviyo.com/careers", 89],
  ["Iterable", "US / UK", "cross-channel marketing automation", "https://iterable.com/careers/", 89],
  ["MailerLite", "Europe / Remote", "email marketing for small businesses", "https://www.mailerlite.com/jobs", 88],
  ["SparkPost (Bird)", "Europe / Global", "high-volume email sending and analytics", "https://bird.com/careers", 93],
  ["SocketLabs", "US", "email delivery and SMTP relay", "https://www.socketlabs.com/careers/", 92],
  ["Ongage", "Israel / Remote", "email operations across multiple sending vendors", "https://www.ongage.com/careers/", 91],
  ["Lemlist", "Europe", "cold email outreach and warmup", "https://www.lemlist.com/join-lemlist", 86],
  ["Instantly", "US / Remote", "cold email at scale with warmup", "https://instantly.ai/careers", 86],
  ["Smartlead", "US / India", "cold email infrastructure and deliverability", "https://www.smartlead.ai/", 87],
  ["Validity", "US / UK", "deliverability monitoring (Everest, Return Path) and data quality", "https://www.validity.com/careers/", 91],
  ["Halon", "Europe", "a scriptable MTA for large senders and mailbox providers", "https://halon.io/company", 95],
];

const SEO: Row[] = [
  ["Semrush", "US / Europe", "SEO, content and competitive research tools", "https://careers.semrush.com/", 92],
  ["Ahrefs", "Singapore / Remote", "backlink, keyword and site-audit data", "https://ahrefs.com/careers", 92],
  ["Screaming Frog", "UK", "the SEO Spider crawler and log file analyser", "https://www.screamingfrog.co.uk/careers/", 93],
  ["Surfer SEO", "Europe", "content optimisation and on-page SEO", "https://surfer.ai/", 88],
  ["Clearscope", "US", "content optimisation for search", "https://www.clearscope.io/careers", 86],
  ["MarketMuse (Siteimprove)", "US / Europe", "AI content planning and topic modelling", "https://careers.siteimprove.com/", 85],
  ["Conductor", "US", "enterprise SEO and website monitoring", "https://www.conductor.com/careers/", 91],
  ["BrightEdge", "US", "enterprise SEO and content performance", "https://www.brightedge.com/careers", 89],
  ["Botify", "Europe / US", "enterprise crawl, log and render analysis", "https://www.botify.com/careers", 94],
  ["Lumar (Deepcrawl)", "UK / US", "website crawling and technical SEO monitoring", "https://www.lumar.io/careers/", 94],
  ["Moz", "US", "SEO software and link data", "https://moz.com/about/jobs", 87],
  ["SE Ranking", "Europe / UK", "rank tracking and SEO platform", "https://seranking.com/careers.html", 88],
  ["Similarweb", "Israel / Global", "web traffic and search intelligence", "https://www.similarweb.com/corp/careers/", 86, DATA_ROLES],
  ["SearchPilot", "UK", "SEO A/B testing for large websites", "https://www.searchpilot.com/jobs", 93],
  ["Writesonic", "US / India", "AI content and AI-search (GEO) visibility tools", "https://writesonic.com/careers", 90],
];

/** Where the careers page is hosted elsewhere, or belongs to a parent company, the product's own domain is given here. */
const DOMAINS: Record<string, string> = {
  Dust: "dust.tt", Composio: "composio.dev", "Postmark (ActiveCampaign)": "postmarkapp.com", "Mailgun (Sinch)": "mailgun.com",
  "SendGrid (Twilio)": "sendgrid.com", "MarketMuse (Siteimprove)": "marketmuse.com", "Surfer SEO": "surferseo.com",
};

const DEFAULT_ROLES: Record<TargetTrack, string[]> = { fde: FDE_ROLES, email: EMAIL_ROLES, seo: SEO_ROLES };
const rows = (track: TargetTrack, list: Row[]): TargetCompany[] =>
  list.map(([company, region, domainFocus, careersUrl, fitScore, targetRoles]) => ({ company, track, region, domainFocus, targetRoles: targetRoles ?? DEFAULT_ROLES[track], careersUrl, domain: DOMAINS[company] ?? companyDomain(careersUrl) ?? "", contactEmail: null, fitScore }));

export const TARGET_COMPANIES: TargetCompany[] = [...rows("fde", FDE), ...rows("email", EMAIL), ...rows("seo", SEO)];

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** The Opportunity row id of a target company. Stable, so seeding twice never duplicates a row. */
export const targetId = (t: Pick<TargetCompany, "company">) => `target-${slug(t.company)}`;

const BY_ID = new Map(TARGET_COMPANIES.map((t) => [targetId(t), t]));
export const targetById = (id: string | null | undefined) => (id ? BY_ID.get(id) ?? null : null);
export const targetIds = (track?: TargetTrack) => TARGET_COMPANIES.filter((t) => !track || t.track === track).map(targetId);

/** The directory as Opportunity rows, so the cards, status tracking, pitches and LinkedIn notes all work on them. */
export const targetOpportunities = (now = new Date()): Prisma.OpportunityCreateManyInput[] =>
  TARGET_COMPANIES.map((t) => ({
    id: targetId(t),
    title: t.targetRoles.join(" / "),
    company: t.company,
    source: TARGET_SOURCE,
    roleType: "FULL_TIME",
    location: t.region,
    url: t.careersUrl,
    description: `${t.company}: ${t.domainFocus}. Target roles: ${t.targetRoles.join(", ")}.`,
    matchScore: t.fitScore,
    matchReason: `Target company, ${TARGET_TRACKS[t.track].label}: ${t.domainFocus}. This is not a listing: the link opens the company's careers page, and the score is a hand-set estimate of domain fit.`,
    skillsMatched: [TARGET_TRACKS[t.track].label],
    contactInfo: t.contactEmail,
    // Keeps the daily sync from rescoring a row that is not a listing.
    aiProcessed: true,
    postedAt: now,
  }));
