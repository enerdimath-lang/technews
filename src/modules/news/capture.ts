import { SAVED_TRACK } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { fetchPageMeta } from "@/modules/shared/http";
import { guessResourceType, type ClipKind } from "@/modules/news/clips";
import { classifyClip, formatNote, processNews } from "@/modules/news/llm";
import { scoreJobs } from "@/modules/opportunities/llm";
import { findUrls, truncate } from "@/modules/shared/text";

export async function saveNote(rawContent: string, source: string) {
  const formatted = await formatNote(rawContent);
  return db().briefingNote.create({ data: { rawContent, source, ...formatted } });
}

export type ClipResult = { kind: ClipKind | "NOTE"; title: string; duplicate: boolean };

/** Sorts a forwarded message into the right tab. News without a link becomes a briefing note. */
export async function saveClip(message: string, source: string): Promise<ClipResult> {
  const url = findUrls(message)[0] ?? null;
  const words = message.replace(/https?:\/\/\S+/g, "").trim();
  const meta = url ? await fetchPageMeta(url) : null;
  const title = truncate(meta?.title || words.split("\n")[0] || url || "Untitled", 200);
  const body = [words, meta?.description].filter(Boolean).join("\n");
  const kind = await classifyClip([message, meta?.title, meta?.description].filter(Boolean).join("\n"));

  if (kind === "OPPORTUNITY") {
    const existing = url ? await db().opportunity.findUnique({ where: { url } }) : await db().opportunity.findFirst({ where: { url: null, description: body } });
    if (existing) return { kind, title: existing.title, duplicate: true };
    const job = { title, company: url ? new URL(url).hostname.replace(/^www\./, "") : "Shared by you", location: "See post", description: body || title, source };
    const result = (await scoreJobs([job])).results[0]!;
    const row = await db().opportunity.create({ data: { ...job, ...result, url, status: "SAVED", postedAt: new Date() } });
    return { kind, title: row.title, duplicate: false };
  }

  if (kind === "LEARNING") {
    const existing = await db().learningItem.findFirst({ where: url ? { url } : { title, notes: words } });
    if (existing) return { kind, title: existing.title, duplicate: true };
    const row = await db().learningItem.create({ data: { title, url, track: SAVED_TRACK, resourceType: guessResourceType(url), tags: ["phone"], notes: words } });
    return { kind, title: row.title, duplicate: false };
  }

  if (!url) {
    const existing = await db().briefingNote.findFirst({ where: { rawContent: message } });
    const note = existing ?? (await saveNote(message, source));
    return { kind: "NOTE", title: note.title, duplicate: Boolean(existing) };
  }
  const existing = await db().newsItem.findUnique({ where: { url } });
  if (existing) return { kind, title: existing.plainTitle, duplicate: true };
  const story = { title, excerpt: body, source, category: "DEV_TOOLS" as const };
  const result = (await processNews([story])).results[0]!;
  const row = await db().newsItem.create({ data: { ...story, ...result, url, publishedAt: new Date() } });
  return { kind, title: row.plainTitle, duplicate: false };
}
