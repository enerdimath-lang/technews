import { CATEGORY_KEYS, SAMPLE_SOURCE, TELEGRAM_SOURCE, type CategoryKey } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { fetchPageMeta } from "@/integrations/http";
import { NEWS_SOURCES, type RawStory } from "@/integrations/newsFeeds";
import { processNews } from "@/modules/news/llm";
import { basicNews } from "@/modules/news/heuristics";
import { inBatches, type IngestResult } from "@/modules/shared/run";
import { isUsableHeadline, sameStory, titleTokens } from "@/modules/shared/text";

const DAY = 86_400_000;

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
