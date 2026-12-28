import type { Prisma } from "@/generated/prisma/client";
import { SAMPLE_SOURCE } from "@/modules/shared/constants";
import { basicTalkingPoint } from "@/modules/news/heuristics";

type Sample = Pick<Prisma.NewsItemCreateManyInput, "title" | "url" | "category" | "summaryBullets" | "actionableTip" | "toolTags">;

const SAMPLES: Sample[] = [
  {
    title: "Sample: MCP gives AI apps one standard way to use your tools", url: "https://modelcontextprotocol.io/docs/getting-started/intro", category: "AI_MODELS",
    summaryBullets: ["MCP is an open standard that connects AI apps to outside data and tools.", "You write one server, and any app that supports MCP can use it."],
    actionableTip: "Wrap a client's internal API in a small MCP server so their team can use it from an AI assistant.", toolTags: ["MCP"],
  },
  {
    title: "Sample: n8n lets you build automations visually or with code", url: "https://github.com/n8n-io/n8n", category: "DEV_TOOLS",
    summaryBullets: ["n8n is a workflow automation tool that you can host yourself.", "You can drop in JavaScript when the visual blocks are not enough."],
    actionableTip: "Use it to prototype a lead-capture workflow before writing a custom Node.js service.", toolTags: ["n8n"],
  },
  {
    title: "Sample: Security stories about breaches, patches and attacks appear here", url: "https://owasp.org/www-project-top-ten/", category: "CYBERSECURITY",
    summaryBullets: ["This topic follows new vulnerabilities, supply-chain attacks and email fraud.", "Each card says what happened in plain words and what to check in your own systems."],
    actionableTip: "Read the OWASP Top Ten once and note which item your last project handled worst.", toolTags: [],
  },
  {
    title: "Sample: Core Web Vitals measure how a page feels to visitors", url: "https://web.dev/articles/vitals", category: "MARKETING_SEO",
    summaryBullets: ["Google tracks loading speed, response to taps and layout stability.", "Each measure has a clear target that you can test."],
    actionableTip: "Offer a short Core Web Vitals audit as a first step with a new SEO client.", toolTags: ["Core Web Vitals"],
  },
  {
    title: "Sample: Indian startup funding, hiring and policy news appears here", url: "https://news.google.com/search?q=India%20AI%20startup%20funding&hl=en-IN&gl=IN&ceid=IN:en", category: "INDIA_TECH",
    summaryBullets: ["This topic follows Indian startups, funding rounds and tech policy.", "Newly funded teams are often the first to hire engineers."],
    actionableTip: "Watch for funded startups whose product matches your stack, and check their careers page.", toolTags: [],
  },
  {
    title: "Sample: Local Hyderabad and Andhra Pradesh tech news appears here", url: "https://news.google.com/search?q=Hyderabad%20tech%20startup%20AI&hl=en-IN&gl=IN&ceid=IN:en", category: "HYD_AP_INDIA",
    summaryBullets: ["This topic follows startups, IT policy and new offices close to you.", "Stories come from Google News searches that you can edit in src/modules/news/ingestor.ts."],
    actionableTip: "Watch for new local offices that may need engineers or vendors soon.", toolTags: [],
  },
];

/** Sample rows explain each topic. The first successful sync removes them. */
export const sampleNews = (): Prisma.NewsItemCreateManyInput[] =>
  SAMPLES.map((item, i) => ({
    ...item, id: `sample-news-${i + 1}`, plainTitle: item.title, source: SAMPLE_SOURCE,
    talkingPoint: basicTalkingPoint(item.category, item.title), publishedAt: new Date(Date.now() - (i + 1) * 3_600_000),
  }));
