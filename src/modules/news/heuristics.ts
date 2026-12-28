import type { CategoryKey } from "@/modules/shared/constants";
import { cleanFeedText, sameStory, sentences, titleTokens, truncate } from "@/modules/shared/text";

/** Keyword-based processing. Runs when there is no LLM key or an LLM call fails. */

const TOOL_PATTERN =
  /\b(MCP|n8n|Twilio|LangChain|LangGraph|LlamaIndex|Ollama|vLLM|Hugging Face|Claude Code|Claude|ChatGPT|Codex|GPT-[\w.]+|Gemini|Llama|Mistral|DeepSeek|Qwen|Cursor|Windsurf|Copilot|Next\.js|React|Node\.js|Bun|Deno|Vite|Tailwind|Prisma|Drizzle|PostgreSQL|Postgres|SQLite|Redis|Supabase|Neon|Vercel|Cloudflare|Docker|Kubernetes|FastAPI|PyTorch|Zapier|HubSpot|Google Ads|Search Console|Performance Max|WordPress|Shopify|Playwright|TypeScript|Rust)\b/g;

export const extractTools = (text: string, max = 5) => [...new Set(text.match(TOOL_PATTERN) ?? [])].slice(0, max);

type TipRule = [pattern: RegExp, tip: string];

/** The first matching rule wins. {tool} becomes the first tool named in the story; rules using it are skipped when none is named. */
const TIP_RULES: Record<CategoryKey, TipRule[]> = {
  AI_MODELS: [
    [/\b(pric(e|es|ing)|cheaper|cost|tokens? per|rate limits?)\b/i, "Compare the price with what your current AI feature costs per request before you switch."],
    [/\b(vulnerabilit\w*|prompt injection|jailbreak\w*|security|leak\w*)\b/i, "Test your own AI features for the same weakness, especially where a model reads user text."],
    [/\b(voice|speech|audio|realtime|real-time)\b/i, "Think of one phone or voice task a client still does by hand, and sketch a small demo for it."],
    [/\b(images?|vision|video|multimodal)\b/i, "Try it on a real client document or screenshot and check how accurate the result is."],
    [/\b(agents?|agentic|mcp|tool calling)\b/i, "Pick one repeated task in a client project and test whether an agent can finish it safely."],
    [/\b(open[- ](source|weights?)|local(ly)?|self-host\w*)\b/i, "Check the licence and hardware needs: running it yourself could suit clients with private data."],
    [/\b(finance|financial|health\w*|legal|education|enterprise)\b/i, "Use this as an opening line when you pitch AI work to a client in the same industry."],
    [/\b(launch\w*|releas\w*|introduc\w*|new model|benchmark\w*)\b/i, "Run five of your real prompts through {tool} and compare the answers with your current model."],
  ],
  DEV_TOOLS: [
    [/\b(vulnerabilit\w*|cve|exploit\w*|malware|supply chain|security|forged?|patch(ed)?)\b/i, "Check whether any of your live projects use this, and update or fix them first."],
    [/\b(deprecat\w*|breaking change\w*|migrat\w*|end of life)\b/i, "Search your package.json files for this and plan the change before it becomes urgent."],
    [/\b(jwt|auth\w*|login|oauth|tokens?)\b/i, "Compare this with the sign-in code in one of your Node.js apps and note one thing to tighten."],
    [/\b(postgres\w*|sql\w*|database|redis|index(es|ing)?)\b/i, "Try the idea on your slowest database query and measure the time before and after."],
    [/\b(agents?|mcp|llms?|claude|gpt|copilot|cursor|codex)\b/i, "Try it on one small coding task this week and note how much time it saves."],
    [/\b(automat\w*|workflow\w*|webhooks?|n8n|zapier)\b/i, "Match this to one manual step in a client's process and offer to automate it."],
    [/\b(performance|faster|speed|latency|benchmark\w*|timed)\b/i, "Measure one slow page or endpoint of yours first, so you can tell whether this helps."],
    [/\b(css|ui|design|component\w*|animation\w*|portfolio)\b/i, "Save one idea from this for your portfolio or the next client screen you build."],
    [/\b(repository|open[- ]source|github|library|framework)\b/i, "Read the README and recent issues, then try it in a throwaway project before using it for a client."],
    [/./, "Spend 15 minutes trying {tool} on a side project, then decide if it earns a place in your toolkit."],
  ],
  CYBERSECURITY: [
    [/\b(npm|pypi|package|dependenc\w*|supply chain|typosquat\w*)\b/i, "Run npm audit on one live project and check whether you depend on anything named here."],
    [/\b(phishing|spoof\w*|e-?mail|dmarc|dkim|spf)\b/i, "Check SPF, DKIM and DMARC on one sending domain you manage, and tighten the DMARC policy if it is still p=none."],
    [/\b(api keys?|tokens?|secrets?|credentials?|passwords?|leak\w*|breach\w*)\b/i, "Rotate one long-lived key you own this week, and confirm no secret is committed to a repository."],
    [/\b(webhooks?|ssrf|injection|xss|csrf|deserializ\w*)\b/i, "Check that every inbound webhook verifies its signature and that outgoing fetches refuse private addresses."],
    [/\b(ransomware|malware|trojan|botnet|backdoor)\b/i, "Confirm your backups restore: do one test restore of a real database this month."],
    [/\b(zero[- ]day|cve|vulnerabilit\w*|exploit\w*|patch\w*|update)\b/i, "Check whether any server or library you run is affected, and patch it before other work."],
    [/\b(ai|llms?|prompt injection|agents?|chatbot)\b/i, "Test one of your AI features with hostile input and confirm it cannot act outside its allowed tools."],
  ],
  MARKETING_SEO: [
    [/\b(performance max|google ads|ad spend|budget\w*|bidding|campaigns?|ppc|demand gen)\b/i, "Open one ad account you manage and check whether this setting or report changes its budget."],
    [/\b(core update|algorithm|rankings?|visibility|traffic)\b/i, "Compare Search Console clicks for the last 28 days on one site before you change anything."],
    [/\b(geo|aeo|ai overviews?|ai search|ai mode|chatgpt|llms?)\b/i, "Ask an AI assistant a question your client should rank for and see which sites it cites."],
    [/\b(schema|structured data|crawl\w*|index(ing|ed)|robots|canonical|noreferrer|referrer|sitemap)\b/i, "Run this check on one client site and send them a short note with what you found."],
    [/\b(analytics|ga4|conversions?|tracking|attribution|tag manager)\b/i, "Make one test conversion on a client site and confirm it is recorded correctly."],
    [/\b(email\w*|newsletter|deliverability|smtp)\b/i, "Send a test email from one client domain and check its SPF, DKIM and DMARC results."],
    [/\b(jobs?|hiring|salary|career)\b/i, "Add the skill names mentioned here to your profile if you really have them."],
    [/\b(content|blog|wordpress|local|reviews?)\b/i, "Pick one client page this applies to and improve it this week."],
  ],
  INDIA_TECH: [
    [/\b(funding|raises?|raised|series [a-e]|seed|investment|valuation|crore|million)\b/i, "Newly funded teams hire within weeks: check their careers page and save matching roles in Opportunities."],
    [/\b(layoffs?|hiring|jobs?|recruit\w*|gcc|capability cent\w*|talent)\b/i, "Note which skills this story says are in demand, and check that your profile names the ones you have."],
    [/\b(ai|llms?|genai|agents?|data cent\w*|semiconductor|chips?)\b/i, "Find one Indian company named here that builds with AI and look at the roles it is hiring for."],
    [/\b(policy|regulat\w*|dpdp|rbi|sebi|meity|government|tax)\b/i, "Write down how this rule would change a product you have built, in two plain sentences."],
    [/\b(saas|startup|unicorn|ipo|acquisition|acquires?)\b/i, "Look up the product named here and note one integration or automation you could build for it."],
  ],
  HYD_AP_INDIA: [
    [/\b(funding|raises?|raised|series [a-e]|seed|investment|valuation|crore|million)\b/i, "Newly funded teams often need developers: find the founder on LinkedIn and send a short intro."],
    [/\b(hiring|jobs?|recruit\w*|vacanc\w*|campus|gcc|capability cent\w*)\b/i, "Check the careers page of the company named here and save matching roles in Opportunities."],
    [/\b(event|summit|conference|meetup|hackathon|expo)\b/i, "Check the date and entry rules: one local event can bring more leads than many cold emails."],
    [/\b(government|govt|policy|minister|scheme|cabinet|naidu|lokesh|land)\b/i, "Look for tenders, grants or startup schemes linked to this that a small tech team can apply for."],
    [/\b(launch\w*|opens?|inaugurat\w*|expan\w*|office|campus|hub)\b/i, "Note the company and location: new offices usually look for local vendors and engineers."],
  ],
};

const FALLBACK_TIPS: Record<CategoryKey, string[]> = {
  AI_MODELS: [
    "Write down one client problem this could solve, then test the idea with a small prompt.",
    "Explain this to a client in two plain sentences: it is an easy way to start an AI conversation.",
    "Check whether this could make one AI feature you maintain more reliable.",
  ],
  DEV_TOOLS: [
    "Note one idea here that would simplify a Node.js or React project you maintain.",
    "Share the main lesson with your team or on LinkedIn in three short lines.",
    "Bookmark it and try the main idea the next time you start a small project.",
  ],
  CYBERSECURITY: [
    "Pick one system you run and check whether this weakness applies to it.",
    "Add the lesson from this story to the checklist you use before you deploy.",
    "Explain this risk to a client in two plain sentences, and say what you would check first.",
  ],
  MARKETING_SEO: [
    "Check whether this affects a site or ad account you manage and note one change to make.",
    "Turn this into a two-line update for a client so they see you are watching their market.",
    "Add this to your next SEO audit checklist and test it on one live page.",
  ],
  INDIA_TECH: [
    "Look up the company named here and check whether it hires for your skills.",
    "Note what this says about where Indian tech teams are spending money this year.",
    "Share this with one contact in the industry and ask what they are seeing.",
  ],
  HYD_AP_INDIA: [
    "Look up the main organisation named here: it could be a local client, employer or partner.",
    "Share this with one local contact and ask how it affects their work.",
    "Save the names in this story to your list of local companies to approach.",
  ],
};

export function basicTip(category: CategoryKey, title: string, excerpt: string) {
  // The headline says what a story is about, so it is checked before the longer text.
  const tool = extractTools(title)[0] ?? extractTools(excerpt)[0];
  for (const text of [title, excerpt]) {
    const rule = TIP_RULES[category].find(([pattern, tip]) => pattern.test(text) && (tool || !tip.includes("{tool}")));
    if (rule) return rule[1].replace("{tool}", tool ?? "");
  }
  const options = FALLBACK_TIPS[category];
  const hash = [...title].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) % 9973, 7);
  return options[hash % options.length]!;
}

/** The clearest sentences of a text, in their original order. */
function cleanestSentences(text: string, title: string, max: number) {
  const headline = titleTokens(title);
  // "Hey everyone 👋 I added..." becomes "I added...".
  const plain = text.replace(/[\p{Extended_Pictographic}\u200d\ufe0f]+/gu, " ").replace(/^\s*(hey|hi|hello)( (everyone|all|folks|there|devs|friends))?\b[\s,!.]*/i, "").replace(/ {2,}/g, " ");
  const scored = sentences(plain, 12, 220).map((sentence, index) => {
    let score = 10 - index;
    if (!/[.!?]["'”’)]?$/.test(sentence)) score -= 5;
    if (/(\.\.\.|…)$/.test(sentence)) score -= 5;
    if (sentence.length < 40) score -= 3;
    if (/https?:\/\/|www\./.test(sentence)) score -= 8;
    if (/^(welcome|thanks|in this (article|post|video|tutorial))\b/i.test(sentence)) score -= 8;
    if (/\b(subscribe|sign up|newsletter|click here|cookies?|sponsored|follow (me|us)|all rights reserved)\b/i.test(sentence)) score -= 12;
    if (sameStory(headline, titleTokens(sentence))) score -= 6;
    return { sentence, index, score };
  });
  const good = scored.filter((s) => s.score > 0);
  return (good.length ? good : scored)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .sort((a, b) => a.index - b.index)
    .map((s) => s.sentence);
}

const TALKING_ANGLES: Record<CategoryKey, string> = {
  AI_MODELS: "I keep the model behind a schema-checked interface, so trying a new one is a small, testable change.",
  DEV_TOOLS: "I would try it on one small service and measure the result before using it on client work.",
  CYBERSECURITY: "It is why I verify webhook signatures, keep dependencies patched and treat all inbound data as untrusted.",
  MARKETING_SEO: "I would confirm the effect in Search Console data before changing anything on a live site.",
  INDIA_TECH: "It shows where Indian teams are investing, and that shapes which problems I prepare for.",
  HYD_AP_INDIA: "It shows how quickly the local tech scene is growing, which is good for engineers based here.",
};

/** One sentence to say in an interview. It only repeats the headline, so it cannot state a fact the story does not. */
export function basicTalkingPoint(category: CategoryKey, plainTitle: string) {
  const headline = truncate(plainTitle.replace(/^Sample:\s*/i, "").replace(/[.!?]+$/, ""), 110);
  return `I read this week that "${headline}". ${TALKING_ANGLES[category]}`;
}

export function basicNews(item: { title: string; excerpt: string; source: string; category: CategoryKey }) {
  const excerpt = cleanFeedText(item.excerpt);
  const bullets = cleanestSentences(excerpt, item.title, 2);
  if (!bullets.length && excerpt.length > 8) bullets.push(truncate(excerpt, 200));
  return {
    plainTitle: item.title,
    category: item.category,
    summaryBullets: bullets.length ? bullets : [`${item.source} shared only the headline. Open the article for the details.`],
    actionableTip: basicTip(item.category, item.title, excerpt),
    talkingPoint: basicTalkingPoint(item.category, item.title),
    toolTags: extractTools(`${item.title} ${excerpt}`),
  };
}
