import type { CategoryKey, CompanySizeKey, ResourceTypeKey, RoleTypeKey } from "@/lib/constants";
import { OFF_TARGET_TITLES, SKILL_GROUPS } from "@/lib/profile";
import { cleanFeedText, sameStory, sentences, titleTokens, truncate } from "@/lib/text";

/** Keyword-based processing. Runs when there is no LLM key or an LLM call fails. */

const TOOL_PATTERN =
  /\b(MCP|n8n|Twilio|LangChain|LangGraph|LlamaIndex|Ollama|vLLM|Hugging Face|Claude Code|Claude|ChatGPT|Codex|GPT-[\w.]+|Gemini|Llama|Mistral|DeepSeek|Qwen|Cursor|Windsurf|Copilot|Next\.js|React|Node\.js|Bun|Deno|Vite|Tailwind|Prisma|Drizzle|PostgreSQL|Postgres|SQLite|Redis|Supabase|Neon|Vercel|Cloudflare|Docker|Kubernetes|FastAPI|PyTorch|Zapier|HubSpot|Google Ads|Search Console|Performance Max|WordPress|Shopify|Playwright|TypeScript|Rust)\b/g;

const extractTools = (text: string, max = 5) => [...new Set(text.match(TOOL_PATTERN) ?? [])].slice(0, max);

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
  MARKETING_SEO: [
    "Check whether this affects a site or ad account you manage and note one change to make.",
    "Turn this into a two-line update for a client so they see you are watching their market.",
    "Add this to your next SEO audit checklist and test it on one live page.",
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

export function basicNews(item: { title: string; excerpt: string; source: string; category: CategoryKey }) {
  const excerpt = cleanFeedText(item.excerpt);
  const bullets = cleanestSentences(excerpt, item.title, 2);
  if (!bullets.length && excerpt.length > 8) bullets.push(truncate(excerpt, 200));
  return {
    plainTitle: item.title,
    category: item.category,
    summaryBullets: bullets.length ? bullets : [`${item.source} shared only the headline. Open the article for the details.`],
    actionableTip: basicTip(item.category, item.title, excerpt),
    toolTags: extractTools(`${item.title} ${excerpt}`),
  };
}

const ROLE_LABELS: [RegExp, RoleTypeKey][] = [
  [/^freelance(r)?$/, "FREELANCE"], [/^part time$/, "PART_TIME"],
  [/^(contract(or)?|temporary|fixed term)$/, "CONTRACT"], [/^full time$/, "FULL_TIME"],
];

/** Job boards that state the employment type have it saved as the first line of the description. */
export function labelledRoleType(description: string): RoleTypeKey | null {
  const label = description.split("\n", 1)[0]!.trim().toLowerCase().replace(/[-_]/g, " ");
  return ROLE_LABELS.find(([pattern]) => pattern.test(label))?.[1] ?? null;
}

const CONTRACT = /(?<!smart )\bcontract(or)?\b(?! (management|testing|law|negotiations?|reviews?|intelligence|analysis|lifecycle|administration))|\bc2c\b|\bcorp[- ]to[- ]corp\b|\bfixed[- ]term\b/i;
const HOURLY = /\b(hourly (rate|contract|basis|gig|project|pay)|paid hourly|per[- ]hour basis)\b/i;
const PART_TIME = /\bpart[- ]?time\b/i;

/** Order of trust: the title, the board's own label, then the opening of the description. */
export function detectRoleType(title: string, description = ""): RoleTypeKey {
  if (/\bfreelanc|\bgig\b|\bproject[- ]based\b/i.test(title)) return "FREELANCE";
  if (PART_TIME.test(title)) return "PART_TIME";
  if (CONTRACT.test(title) || /\bhourly\b/i.test(title)) return "CONTRACT";
  const label = labelledRoleType(description);
  if (label) return label;
  const opening = description.slice(0, 600);
  if (/\bfreelance(r|rs)?\b(?! (marketplace|platform|network))|\b(paid|short[- ]term|one[- ]off) gig\b|\bproject[- ]based (work|role|contract|basis|engagement|gig)\b/i.test(opening)) return "FREELANCE";
  if (PART_TIME.test(opening)) return "PART_TIME";
  if (CONTRACT.test(opening) || HOURLY.test(description)) return "CONTRACT";
  return "FULL_TIME";
}

export function detectCompanySize(text: string): CompanySizeKey | null {
  if (/\bfortune (100|500)\b|\b[1-9]\d?,\d{3}\+? (employees|people)\b/i.test(text)) return "ENTERPRISE";
  if (/\bYC [SWFX]\d{2}\b|\b(pre-)?seed\b|\bfounding (engineer|team|\w+ engineer)\b|\bearly[- ]stage\b|\bseries a\b|\bsmall team\b|\bteam of ([2-9]|[1-4]\d)\b/i.test(text)) return "SMALL_STARTUP";
  if (/\bseries [b-e]\b/i.test(text)) return "MID_SIZE";
  return null;
}

/** Points lost when someone in India probably cannot take the job. */
function locationPenalty(location: string, description: string) {
  if (/\b(india|hyderabad|bangalore|bengaluru|worldwide|anywhere|global(ly)?)\b/i.test(location)) return 0;
  if (/\b(must (be|reside|live) (based )?in the (us|united states|uk|eu)|us citizen(ship)?|security clearance|no visa sponsorship)\b/i.test(description)) return 35;
  if (/\bon-?site\b|\bhybrid\b|\bin[- ]person\b|\bonly\b/i.test(location)) return 35;
  if (/\b(us|usa|u\.s\.a?|united states|uk|eu|europe|canada|americas?|latam)\b/i.test(location)) return 25;
  if (/^remote \((?!.*\b(any\w*|apac|asia|emea|world|time ?zones?|utc|gmt)\b)/i.test(location)) return 25;
  return 0;
}

/** An email or X/Telegram handle, including the usual "name [at] company [dot] com" spelling. */
export function extractContact(text: string): string | null {
  const plain = text
    .replace(/\s*[[({<]\s*at\s*[\])}>]\s*/gi, "@")
    .replace(/\s*[[({<]\s*dot\s*[\])}>]\s*/gi, ".");
  const email = /\b[a-z0-9][\w.+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/i.exec(plain)?.[0];
  if (email) return email;
  const handle = /\b(?:twitter|telegram|x\.com|dm(?: me)?(?: on x)?|t\.me)\b[:\s/]*@?([a-z0-9_]{3,30})\b/i.exec(plain);
  return handle && /@|\.com\/|t\.me\//i.test(handle[0]) ? `@${handle[1]}` : null;
}

const clamp = (n: number) => Math.max(1, Math.min(100, Math.round(n)));

/** Small teams get a fixed boost so they sort above equal matches at larger companies. */
export const boostForSize = (score: number, size: CompanySizeKey | null) =>
  clamp(score + (size === "SMALL_STARTUP" ? 8 : size === "ENTERPRISE" ? -4 : 0));

export function basicJobScore(job: { title: string; location: string; description: string }) {
  const text = `${job.title}\n${job.description}`;
  const matched = SKILL_GROUPS.filter((g) => g.pattern.test(text));
  let score = 12 + matched.reduce((sum, g) => sum + g.weight, 0);
  if (matched.some((g) => g.pattern.test(job.title))) score += 10;
  if (/\b(engineer|developer|full[- ]?stack|seo|growth|automation|marketing technolog\w+|architect)\b/i.test(job.title)) score += 6;
  else score -= 15;
  if (/\b(india|hyderabad|worldwide|anywhere|global)\b/i.test(job.location)) score += 8;
  const penalty = locationPenalty(job.location, job.description);
  const titleSkill = matched.some((g) => g.name !== "Full-stack" && g.pattern.test(job.title));
  const offTarget = !titleSkill && OFF_TARGET_TITLES.test(job.title);
  score = Math.min(score, 92) - penalty - (offTarget ? 45 : 0);
  const skills = matched.map((g) => g.name);
  return {
    matchScore: clamp(score),
    matchReason: `${skills.length ? `Mentions ${skills.slice(0, 3).join(", ")}, which match your profile.` : "Few direct keyword matches with your profile."}${offTarget ? " The job title points to a different specialty." : ""}${penalty ? ` Location may rule you out: ${job.location}.` : ""}`,
    skillsMatched: skills,
    roleType: detectRoleType(job.title, job.description),
    companySizeTag: detectCompanySize(text),
  };
}

export type ClipKind = "NEWS" | "OPPORTUNITY" | "LEARNING";

export function guessClipKind(text: string): ClipKind {
  if (/\b(hiring|job opening|we'?re looking for|apply (now|here)|freelanc\w*|vacanc\w+|send (your )?(cv|resume))\b/i.test(text)) return "OPPORTUNITY";
  if (/youtube\.com|youtu\.be|github\.com|\b(tutorial|course|documentation|how to|guide|learn)\b|\/docs?\//i.test(text)) return "LEARNING";
  return "NEWS";
}

export function guessResourceType(url: string | null): ResourceTypeKey {
  if (!url) return "ARTICLE";
  if (/youtube\.com|youtu\.be|vimeo\.com/i.test(url)) return "VIDEO";
  if (/github\.com|gitlab\.com/i.test(url)) return "REPO";
  if (/\bdocs?\b|developers?\./i.test(url)) return "DOCS";
  return "ARTICLE";
}

export function basicNote(raw: string) {
  const lines = raw.split("\n").map((l) => l.replace(/^[-•*#>\s]+/, "").trim()).filter(Boolean);
  const bullets = sentences(raw, 6);
  return {
    title: truncate(lines[0] ?? "Untitled note", 90),
    formattedSummary: bullets.length ? bullets : lines.slice(0, 5).map((l) => truncate(l, 200)),
    tags: extractTools(raw).map((t) => t.toLowerCase()),
  };
}
