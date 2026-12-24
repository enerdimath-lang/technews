import Parser from "rss-parser";
import { CATEGORY_KEYS, SAMPLE_SOURCE, TELEGRAM_SOURCE, type CategoryKey } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { fetchJson, fetchPageMeta, fetchText } from "@/modules/shared/http";
import { processNews } from "@/modules/news/llm";
import { basicNews } from "@/modules/news/heuristics";
import { inBatches, type IngestResult } from "@/modules/shared/run";
import { cleanFeedText, isUsableHeadline, safeUrl, sameStory, titleTokens, truncate } from "@/modules/shared/text";

export type RawStory = { title: string; url: string; source: string; category: CategoryKey; excerpt: string; publishedAt: Date };
type Source = { name: string; category: CategoryKey; maxAgeDays: number; load: (source: Source) => Promise<RawStory[]> };

const DAY = 86_400_000;
const parser = new Parser({ customFields: { item: ["description", "summary"] } });

const rss = (name: string, category: CategoryKey, url: string, maxAgeDays = 3): Source => ({
  name, category, maxAgeDays,
  load: async () => {
    const feed = await parser.parseString(await fetchText(url));
    return feed.items.flatMap((item) => {
      const link = safeUrl(item.link);
      const date = new Date(item.isoDate ?? item.pubDate ?? "");
      if (!link || !item.title || Number.isNaN(date.getTime())) return [];
      const extra = item as { description?: string; summary?: string };
      const body = extra.description || extra.summary || item.content || item.contentSnippet || "";
      return [{ title: cleanFeedText(item.title).replace(/ via @\w+.*$/, ""), url: link, source: name, category, excerpt: truncate(cleanFeedText(String(body)), 1500), publishedAt: date }];
    });
  },
});

/** Google News titles end in " - Publisher" and their descriptions only repeat the headline. */
const googleNews = (query: string, category: CategoryKey, maxAgeDays: number, fixedSource?: string, locale = "hl=en-IN&gl=IN&ceid=IN:en"): Source => {
  const base = rss(fixedSource ?? "Google News", category, `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:${maxAgeDays}d`)}&${locale}`, maxAgeDays);
  return {
    ...base,
    name: fixedSource ?? `Google News: ${query}`,
    load: async (s) =>
      (await base.load(s)).slice(0, 25).map((story) => {
        const cut = story.title.lastIndexOf(" - ");
        return {
          ...story,
          title: cut > 15 ? story.title.slice(0, cut) : story.title,
          source: fixedSource ?? (cut > 15 ? story.title.slice(cut + 3) : "Google News"),
          excerpt: "",
        };
      }),
  };
};

/** Product Hunt titles are bare product names, so the tagline is added to say what the product does. */
const productHunt = (): Source => {
  const base = rss("Product Hunt", "DEV_TOOLS", "https://www.producthunt.com/feed", 2);
  return {
    ...base,
    load: async (s) =>
      (await base.load(s)).map((story) => {
        const tagline = story.excerpt.split("\n")[0]!;
        return tagline ? { ...story, title: truncate(`${story.title}: ${tagline}`, 140) } : story;
      }),
  };
};

const RELEVANT = /\b(ai|llms?|gpt|claude|gemini|openai|anthropic|models?|agents?|mcp|javascript|typescript|node|react|python|rust|postgres\w*|sql\w*|database|api|open[- ]source|github|git|docker|linux|browser|css|web|framework|library|compiler|developer|programming|code|coding|software|seo|google|search|cloud|security|self-host\w*)\b/i;
const AI_WORDS = /\b(ai|llms?|gpt|claude|gemini|openai|anthropic|agents?|mcp|deepseek|qwen|mistral|llama)\b/i;

const hackerNews: Source = {
  name: "Hacker News", category: "DEV_TOOLS", maxAgeDays: 2,
  load: async () => {
    const since = Math.floor((Date.now() - 2 * DAY) / 1000);
    const data = await fetchJson<{ hits: { objectID: string; title?: string; url?: string; story_text?: string; points: number; created_at: string }[] }>(
      `https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=60&numericFilters=${encodeURIComponent(`points>100,created_at_i>${since}`)}`,
    );
    return data.hits.flatMap((hit) => {
      if (!hit.title || !RELEVANT.test(hit.title)) return [];
      const url = safeUrl(hit.url) ?? `https://news.ycombinator.com/item?id=${hit.objectID}`;
      return [{
        title: hit.title, url, source: "Hacker News", category: AI_WORDS.test(hit.title) ? "AI_MODELS" as const : "DEV_TOOLS" as const,
        excerpt: truncate(cleanFeedText(hit.story_text ?? ""), 1500), publishedAt: new Date(hit.created_at),
      }];
    });
  },
};

/** GitHub has no trending API, so this asks its search API for the most-starred repos created this week. */
const githubRising = (language: string): Source => ({
  name: `GitHub ${language}`, category: "DEV_TOOLS", maxAgeDays: 8,
  load: async () => {
    const since = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
    const data = await fetchJson<{ items: { full_name: string; html_url: string; description: string | null; stargazers_count: number; created_at: string }[] }>(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(`language:${language} created:>${since}`)}&sort=stars&order=desc&per_page=5`,
    );
    return data.items.filter((r) => r.description).map((repo) => ({
      title: `${repo.full_name}: ${truncate(repo.description!, 120)}`,
      url: repo.html_url, source: "GitHub", category: "DEV_TOOLS",
      excerpt: `${repo.description} This new ${language} repository gained ${repo.stargazers_count.toLocaleString("en-US")} stars in its first week.`,
      publishedAt: new Date(repo.created_at),
    }));
  },
});

const devTo = (tag: string): Source => ({
  name: `Dev.to ${tag}`, category: "DEV_TOOLS", maxAgeDays: 4,
  load: async () => {
    const posts = await fetchJson<{ title: string; url: string; description: string; published_at: string }[]>(`https://dev.to/api/articles?tag=${tag}&top=3&per_page=6`);
    return posts.flatMap((p) => {
      const url = safeUrl(p.url);
      return url ? [{ title: p.title, url, source: "Dev.to", category: "DEV_TOOLS" as const, excerpt: p.description, publishedAt: new Date(p.published_at) }] : [];
    });
  },
});

const US = "hl=en-US&gl=US&ceid=US:en";

const NEWS_SOURCES: Source[] = [
  rss("Hugging Face", "AI_MODELS", "https://huggingface.co/blog/feed.xml", 5),
  rss("OpenAI", "AI_MODELS", "https://openai.com/news/rss.xml", 5),
  rss("Google AI", "AI_MODELS", "https://blog.google/technology/ai/rss/", 5),
  // Anthropic publishes no RSS feed, and Search Engine Land blocks automated readers.
  googleNews("site:anthropic.com/news", "AI_MODELS", 7, "Anthropic", US),
  hackerNews,
  githubRising("TypeScript"),
  githubRising("JavaScript"),
  githubRising("Python"),
  devTo("node"),
  devTo("react"),
  devTo("ai"),
  productHunt(),
  rss("Changelog", "DEV_TOOLS", "https://changelog.com/news/feed", 7),
  rss("Search Engine Journal", "MARKETING_SEO", "https://www.searchenginejournal.com/feed/"),
  googleNews("site:searchengineland.com", "MARKETING_SEO", 4, "Search Engine Land", US),
  rss("Google Ads Developer Blog", "MARKETING_SEO", "https://ads-developers.googleblog.com/feeds/posts/default?alt=rss", 10),
  rss("The Hacker News", "CYBERSECURITY", "https://feeds.feedburner.com/TheHackersNews"),
  rss("BleepingComputer", "CYBERSECURITY", "https://www.bleepingcomputer.com/feed/"),
  rss("Krebs on Security", "CYBERSECURITY", "https://krebsonsecurity.com/feed/", 7),
  rss("Inc42", "INDIA_TECH", "https://inc42.com/feed/"),
  rss("YourStory", "INDIA_TECH", "https://yourstory.com/feed"),
  googleNews("India AI startup funding", "INDIA_TECH", 3),
  googleNews("Hyderabad tech startup AI", "HYD_AP_INDIA", 4),
  googleNews("Andhra Pradesh IT AI Amaravati Vizag", "HYD_AP_INDIA", 4),
];

const QUOTA: Record<CategoryKey, number> = { AI_MODELS: 7, DEV_TOOLS: 8, CYBERSECURITY: 5, MARKETING_SEO: 6, INDIA_TECH: 5, HYD_AP_INDIA: 5 };

/**
 * Drops repeats, then fills each category's quota by taking turns between
 * sources, so one busy feed cannot crowd out the rest.
 */
export function selectStories(stories: RawStory[], seen: { urls: Set<string>; titles: string[] }, quota = QUOTA): RawStory[] {
  const seenTokens = seen.titles.map(titleTokens);
  const urls = new Set(seen.urls);
  const fresh: RawStory[] = [];
  // Entries with a real excerpt go first, so they win over headline-only copies of the same story.
  const ordered = [...stories].sort((a, b) => Number(b.excerpt.length > 60) - Number(a.excerpt.length > 60) || b.publishedAt.getTime() - a.publishedAt.getTime());
  for (const story of ordered) {
    const tokens = titleTokens(story.title);
    if (urls.has(story.url) || seenTokens.some((t) => sameStory(t, tokens))) continue;
    urls.add(story.url);
    seenTokens.push(tokens);
    fresh.push(story);
  }
  return CATEGORY_KEYS.flatMap((category) => {
    const bySource = new Map<string, RawStory[]>();
    for (const story of fresh) if (story.category === category) bySource.set(story.source, [...(bySource.get(story.source) ?? []), story]);
    const queues = [...bySource.values()].map((q) => q.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()));
    const picked: RawStory[] = [];
    while (picked.length < quota[category] && queues.some((q) => q.length)) {
      for (const queue of queues) {
        const next = queue.shift();
        if (next && picked.length < quota[category]) picked.push(next);
      }
    }
    return picked;
  });
}

async function fetchStories() {
  const errors: string[] = [];
  const batches = await inBatches(NEWS_SOURCES, 1, 6, async ([source]) => {
    try {
      const oldest = Date.now() - source!.maxAgeDays * DAY;
      return (await source!.load(source!)).filter((s) => isUsableHeadline(s.title, s.source) && s.publishedAt.getTime() >= oldest && s.publishedAt.getTime() <= Date.now() + DAY);
    } catch (error) {
      errors.push(`${source!.name}: ${(error as Error).message}`);
      return [];
    }
  });
  return { stories: batches.flat(), errors, failedSources: errors.length, totalSources: NEWS_SOURCES.length };
}

export async function ingestNews(): Promise<IngestResult> {
  const { stories, errors, failedSources, totalSources } = await fetchStories();
  await repairBasicNews();
  const recent = await db().newsItem.findMany({
    where: { OR: [{ createdAt: { gte: new Date(Date.now() - 14 * DAY) } }, { url: { in: stories.map((s) => s.url) } }] },
    select: { url: true, title: true },
  });
  const selected = selectStories(stories, { urls: new Set(recent.map((r) => r.url)), titles: recent.map((r) => r.title) });

  // Some feeds send only a headline. The page's own description gives the summary more to work with.
  await inBatches(selected.filter((s) => s.excerpt.length < 40 && !s.url.includes("news.google.com")), 1, 5, async ([story]) => {
    const meta = await fetchPageMeta(story!.url);
    if (meta?.description) story!.excerpt = meta.description;
  });

  const saved = await inBatches(selected, 6, 3, async (batch) => {
    const { results, error } = await processNews(batch);
    if (error) errors.push(`AI: ${error}`);
    const { count } = await db().newsItem.createMany({ data: batch.map((story, i) => ({ ...story, ...results[i]! })), skipDuplicates: true });
    return count;
  });

  await upgradeBasicNews(errors);
  return { fetched: stories.length, saved: saved.reduce((a, b) => a + b, 0), errors, allSourcesFailed: failedSources === totalSources };
}

/** Applies the current cleaning rules to stories saved without AI, and drops unsaved ones that have no real headline. */
async function repairBasicNews() {
  const rows = await db().newsItem.findMany({
    // Stories you sent from your phone or saved are never deleted here.
    where: { aiProcessed: false, source: { notIn: [SAMPLE_SOURCE, TELEGRAM_SOURCE] }, createdAt: { gte: new Date(Date.now() - 14 * DAY) } },
  });
  const broken = rows.filter((r) => !r.isBookmarked && !isUsableHeadline(r.title, r.source));
  if (broken.length) await db().newsItem.deleteMany({ where: { id: { in: broken.map((r) => r.id) }, isBookmarked: false } });
  await inBatches(rows.filter((r) => !broken.includes(r)), 1, 4, async ([row]) => {
    const { summaryBullets, actionableTip, talkingPoint, toolTags } = basicNews(row!);
    if (row!.actionableTip === actionableTip && row!.talkingPoint === talkingPoint && row!.summaryBullets.join("\n") === summaryBullets.join("\n")) return;
    await db().newsItem.updateMany({ where: { id: row!.id }, data: { summaryBullets, actionableTip, talkingPoint, toolTags } });
  });
}

/** Rewrites recent stories that were saved without AI, for example before a key was added. */
async function upgradeBasicNews(errors: string[]) {
  if (!process.env.LLM_API_KEY || errors.some((e) => e.startsWith("AI:"))) return;
  const rows = await db().newsItem.findMany({
    where: { aiProcessed: false, createdAt: { gte: new Date(Date.now() - 3 * DAY) } },
    orderBy: { publishedAt: "desc" }, take: 18,
  });
  await inBatches(rows, 6, 3, async (batch) => {
    const { results, error } = await processNews(batch);
    if (error) errors.push(`AI: ${error}`);
    await Promise.all(batch.flatMap((row, i) => (results[i]!.aiProcessed ? [db().newsItem.updateMany({ where: { id: row.id }, data: results[i]! })] : [])));
  });
}
