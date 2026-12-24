import { z } from "zod";
import { CATEGORY_KEYS, type CategoryKey } from "@/modules/shared/constants";
import { askJson, batchSchema, isLlmConfigured, rowsById, tags, text, type Draft } from "@/modules/shared/llm";
import { log } from "@/modules/shared/logger";
import { MY_PROFILE } from "@/modules/shared/profile";
import { truncate } from "@/modules/shared/text";
import { basicNote, guessClipKind } from "@/modules/news/clips";
import { basicNews, basicTalkingPoint } from "@/modules/news/heuristics";

// ---------- News ----------

export type NewsInput = { title: string; excerpt: string; source: string; category: CategoryKey };

const newsRow = z.object({
  id: z.coerce.number(),
  plainTitle: text(140),
  category: z.enum(CATEGORY_KEYS),
  summaryBullets: z.array(text(240)).min(1).transform((b) => b.slice(0, 3)),
  actionableTip: text(260),
  // Smaller models sometimes leave this out; the keyword version fills the gap instead of discarding the whole row.
  talkingPoint: z.string().trim().catch("").transform((s) => truncate(s, 240)),
  toolTags: tags(5),
});

const NEWS_PROMPT = `You rewrite tech news for one reader. Their profile:
${MY_PROFILE}

For every input item return {"items":[{"id","plainTitle","category","summaryBullets","actionableTip","talkingPoint","toolTags"}]}.
- plainTitle: clear, jargon-free headline, under 14 words.
- category: AI_MODELS (AI models, labs, research), DEV_TOOLS (developer tools, libraries, open source, engineering), CYBERSECURITY (breaches, vulnerabilities, attacks, security practice), MARKETING_SEO (SEO, ads, analytics, marketing), INDIA_TECH (Indian tech industry, startups, funding, policy) or HYD_AP_INDIA (Hyderabad, Telangana or Andhra Pradesh news). Keep the suggested category unless it is clearly wrong.
- summaryBullets: 2-3 short bullets, at most 3, each under 20 words, on what happened and why it matters. Use 1 if only a headline is given.
- talkingPoint: 1 sentence in the first person that the reader could say in a job interview to show they follow this trend. Start from the news, then link it to how they build software. Do not claim they used the product, and do not invent experience.
- actionableTip: 1 sentence on how the reader can use this in software work, marketing work or client projects. Be specific to the story, and never repeat the same tip for two items.
- toolTags: names of tools, libraries, models or GitHub repos mentioned. Empty array if none.`;

export async function processNews(items: NewsInput[]) {
  let rows = new Map<number, z.infer<typeof newsRow>>();
  let error: string | null = null;
  if (isLlmConfigured()) {
    try {
      const input = items.map((n, id) => ({ id, title: n.title, source: n.source, suggestedCategory: n.category, text: truncate(n.excerpt, 1200) }));
      rows = rowsById((await askJson(NEWS_PROMPT, { items: input }, batchSchema)).items, newsRow);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const results = items.map((item, id) => {
    const row = rows.get(id);
    if (!row) return { ...basicNews(item), aiProcessed: false };
    const { id: _id, ...fields } = row;
    return { ...fields, talkingPoint: fields.talkingPoint || basicTalkingPoint(fields.category, fields.plainTitle), aiProcessed: true };
  });
  return { results, error };
}

// ---------- Notes and phone clips ----------

const noteSchema = z.object({
  title: text(120),
  formattedSummary: z.array(text(300)).min(1).transform((b) => b.slice(0, 10)),
  tags: tags(6),
});

export async function formatNote(raw: string) {
  if (isLlmConfigured()) {
    try {
      return await askJson(
        `Turn a pasted note, link or AI summary into {"title","formattedSummary","tags"}. title: under 12 words. formattedSummary: array of 2-8 plain bullet strings that keep every useful fact and link. tags: 2-5 short lowercase topics.`,
        { note: truncate(raw, 12_000) },
        noteSchema,
      );
    } catch (error) {
      log.warn("llm.format_note_fallback", { error: (error as Error).message });
    }
  }
  return basicNote(raw);
}

export async function classifyClip(raw: string) {
  if (isLlmConfigured()) {
    try {
      const { kind } = await askJson(
        `Classify a message saved from a phone. Return {"kind"}: OPPORTUNITY (a job, gig or client lead), LEARNING (tutorial, course, video, docs or a repo to study) or NEWS (anything else).`,
        { message: truncate(raw, 4000) },
        z.object({ kind: z.enum(["NEWS", "OPPORTUNITY", "LEARNING"]) }),
      );
      return kind;
    } catch (error) {
      log.warn("llm.classify_clip_fallback", { error: (error as Error).message });
    }
  }
  return guessClipKind(raw);
}

// ---------- Drafts ----------
export async function draftRepurpose(news: { plainTitle: string; summaryBullets: string[]; actionableTip: string; url: string }): Promise<{ drafts: Draft; ai: boolean }> {
  if (isLlmConfigured()) {
    const lines = (n: number) => z.array(text(320)).min(1).transform((l) => l.slice(0, n).join("\n"));
    const out = await askJson(
      `Write posts for this person:\n${MY_PROFILE}\n\nReturn {"linkedin":[4 strings],"outreach":[2 strings]}.
linkedin: exactly 4 short lines: what happened, why it matters, a practical takeaway, a question that invites replies. No hashtags.
outreach: exactly 2 lines to a client or recruiter that open with this news and offer one concrete way to help.
Never claim past projects, clients, results or years of experience.`,
      news,
      z.object({ linkedin: lines(4), outreach: lines(2) }),
    );
    return { ai: true, drafts: [{ label: "LinkedIn post", body: `${out.linkedin}\n\n${news.url}` }, { label: "Outreach hook", body: out.outreach }] };
  }
  return {
    ai: false,
    drafts: [
      { label: "LinkedIn post", body: `${news.plainTitle}\n${news.summaryBullets[0] ?? ""}\nMy takeaway: ${news.actionableTip}\nHow would you use this in your work?\n\n${news.url}` },
      { label: "Outreach hook", body: `Saw this today and thought of your team: ${news.plainTitle}\nI build Node.js, React and AI automation projects. Would a quick idea on how to use it be helpful?` },
    ],
  };
}
