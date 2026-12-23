import "dotenv/config";
import { SAMPLE_SOURCE, TRACKS } from "@/lib/constants";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

const [AGENTS, VOICE, API, SEO] = TRACKS;

type Lesson = [slug: string, track: string, title: string, type: "DOCS" | "REPO" | "ARTICLE" | "PROJECT", url: string | null, minutes: number, tags: string[]];
const LESSONS: Lesson[] = [
  ["agents-patterns", AGENTS, "Building effective AI agents: when to use workflows or agents", "ARTICLE", "https://www.anthropic.com/research/building-effective-agents", 45, ["agents", "patterns"]],
  ["structured-outputs", AGENTS, "Structured outputs: get JSON you can trust", "DOCS", "https://developers.openai.com/api/docs/guides/structured-outputs", 45, ["json schema", "zod"]],
  ["tool-calling", AGENTS, "Function calling: let a model use your APIs", "DOCS", "https://developers.openai.com/api/docs/guides/function-calling", 45, ["tools"]],
  ["mcp-intro", AGENTS, "What is the Model Context Protocol (MCP)?", "DOCS", "https://modelcontextprotocol.io/docs/getting-started/intro", 30, ["mcp"]],
  ["mcp-server", AGENTS, "Follow the guide to build an MCP server", "DOCS", "https://modelcontextprotocol.io/docs/develop/build-server", 90, ["mcp", "typescript"]],
  ["agents-build", AGENTS, "Build: an MCP server that searches this hub's saved notes", "PROJECT", null, 135, ["mcp", "node.js"]],
  ["vision", VOICE, "Images and vision: send screenshots and documents to a model", "DOCS", "https://developers.openai.com/api/docs/guides/images-vision", 45, ["vision"]],
  ["realtime", VOICE, "Realtime API: low-latency speech in and out", "DOCS", "https://developers.openai.com/api/docs/guides/realtime", 60, ["voice", "webrtc"]],
  ["media-streams", VOICE, "Twilio Media Streams: get live phone audio into Node.js", "DOCS", "https://www.twilio.com/docs/voice/media-streams", 45, ["twilio", "websockets"]],
  ["livekit", VOICE, "LiveKit Agents: read the example voice agents", "REPO", "https://github.com/livekit/agents", 60, ["voice"]],
  ["vision-build", VOICE, "Build: upload an invoice photo and get clean JSON back", "PROJECT", null, 90, ["vision", "next.js"]],
  ["webhooks", API, "Receive webhooks safely: signatures, retries and fast replies", "DOCS", "https://docs.stripe.com/webhooks", 45, ["webhooks"]],
  ["idempotency", API, "Design predictable APIs with idempotency", "ARTICLE", "https://stripe.com/blog/idempotency", 30, ["api design"]],
  ["bullmq", API, "BullMQ: background jobs and retries in Node.js", "DOCS", "https://docs.bullmq.io/", 60, ["queues", "redis"]],
  ["sre", API, "Google SRE book: read Service Level Objectives and Monitoring", "DOCS", "https://sre.google/sre-book/table-of-contents/", 90, ["reliability"]],
  ["api-build", API, "Build: a webhook receiver with a queue, retries and a failure log", "PROJECT", null, 135, ["node.js", "queues"]],
  ["seo-starter", SEO, "Google's SEO starter guide", "DOCS", "https://developers.google.com/search/docs/fundamentals/seo-starter-guide", 45, ["seo"]],
  ["structured-data", SEO, "How structured data works in Google Search", "DOCS", "https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data", 45, ["schema.org"]],
  ["geo-paper", SEO, "GEO: the research paper on Generative Engine Optimization", "ARTICLE", "https://arxiv.org/abs/2311.09735", 60, ["geo"]],
  ["server-gtm", SEO, "Server-side Google Tag Manager for conversion tracking", "DOCS", "https://developers.google.com/tag-platform/tag-manager/server-side", 60, ["gtm", "conversions"]],
  ["seo-build", SEO, "Build: a script that audits titles, schema and Core Web Vitals for 10 pages", "PROJECT", null, 135, ["seo", "automation"]],
];

const news = (n: number, item: Omit<Prisma.NewsItemCreateInput, "source" | "plainTitle" | "publishedAt">): Prisma.NewsItemCreateInput => ({
  ...item, id: `sample-news-${n}`, plainTitle: item.title, source: SAMPLE_SOURCE, publishedAt: new Date(Date.now() - n * 3_600_000),
});

// Sample rows describe how each section works. The first successful sync removes them.
const NEWS = [
  news(1, {
    title: "Sample: MCP gives AI apps one standard way to use your tools", url: "https://modelcontextprotocol.io/docs/getting-started/intro", category: "AI_MODELS",
    summaryBullets: ["MCP is an open standard that connects AI apps to outside data and tools.", "You write one server, and any app that supports MCP can use it."],
    actionableTip: "Wrap a client's internal API in a small MCP server so their team can use it from an AI assistant.", toolTags: ["MCP"],
  }),
  news(2, {
    title: "Sample: n8n lets you build automations visually or with code", url: "https://github.com/n8n-io/n8n", category: "DEV_TOOLS",
    summaryBullets: ["n8n is a workflow automation tool that you can host yourself.", "You can drop in JavaScript when the visual blocks are not enough."],
    actionableTip: "Use it to prototype a lead-capture workflow before writing a custom Node.js service.", toolTags: ["n8n"],
  }),
  news(3, {
    title: "Sample: Core Web Vitals measure how a page feels to visitors", url: "https://web.dev/articles/vitals", category: "MARKETING_SEO",
    summaryBullets: ["Google tracks loading speed, response to taps and layout stability.", "Each measure has a clear target that you can test."],
    actionableTip: "Offer a short Core Web Vitals audit as a first step with a new SEO client.", toolTags: ["Core Web Vitals"],
  }),
  news(4, {
    title: "Sample: Local Hyderabad, Andhra Pradesh and India news appears here", url: "https://news.google.com/search?q=Hyderabad%20tech%20startup%20AI&hl=en-IN&gl=IN&ceid=IN:en", category: "HYD_AP_INDIA",
    summaryBullets: ["This topic follows startups, IT policy and AI funding close to you.", "Stories come from Google News searches that you can edit in newsIngestor.ts."],
    actionableTip: "Watch for funded local startups that may need a developer soon.", toolTags: [],
  }),
];

const JOBS: Prisma.OpportunityCreateInput[] = [
  {
    id: "sample-job-1", title: "Sample: Founding engineer for AI agents", company: "Example startup", source: SAMPLE_SOURCE, roleType: "FULL_TIME", location: "Remote (Global)",
    description: "Example listing. Build customer-facing AI agents with Node.js, React and MCP.", matchScore: 94, matchReason: "Shows how a strong match with a small team looks.",
    skillsMatched: ["Node.js", "React / Next.js", "AI Agents / RAG / MCP"], companySizeTag: "SMALL_STARTUP", contactInfo: "founder@example.com", postedAt: new Date(),
  },
  {
    id: "sample-job-2", title: "Sample: Marketing automation build", company: "Example agency", source: SAMPLE_SOURCE, roleType: "FREELANCE", location: "Hyderabad", salaryOrRate: "Rate shown here",
    description: "Example listing. Connect forms, CRM and email with webhooks.", matchScore: 72, matchReason: "Shows how a freelance listing looks.",
    skillsMatched: ["API Integrations / Webhooks", "Email Infrastructure"], companySizeTag: "MID_SIZE", postedAt: new Date(),
  },
];

const alreadySynced = (await db().cronRunLog.count({ where: { itemsSaved: { gt: 0 } } })) > 0;

// skipDuplicates makes reruns safe: your statuses and notes are never overwritten.
const lessons = await db().learningItem.createMany({
  data: LESSONS.map(([slug, track, title, resourceType, url, estimatedMinutes, tags], i) => ({ id: `seed-${slug}`, track, title, resourceType, url, estimatedMinutes, tags, sortOrder: i })),
  skipDuplicates: true,
});
if (!alreadySynced) {
  await db().newsItem.createMany({ data: NEWS as Prisma.NewsItemCreateManyInput[], skipDuplicates: true });
  await db().opportunity.createMany({ data: JOBS as Prisma.OpportunityCreateManyInput[], skipDuplicates: true });
  await db().briefingNote.createMany({
    data: [{
      id: "sample-note-1", title: "How to use this inbox", source: SAMPLE_SOURCE, tags: ["getting started"],
      rawContent: "Paste any AI summary, link or idea with the Paste a briefing button.\nConnect your phone with the steps in README.md.",
      formattedSummary: ["Paste any AI summary, link or idea with the Paste a briefing button.", "Connect your phone with the steps in README.md."],
    }],
    skipDuplicates: true,
  });
}
console.log(`Seeded ${lessons.count} learning items${alreadySynced ? "" : " and sample entries"}.`);
await db().$disconnect();
