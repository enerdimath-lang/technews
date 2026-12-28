import { z } from "zod";
import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { SAVED_TRACK } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { guessResourceType } from "@/modules/news/clips";

const patch = z.object({ isRead: z.boolean().optional(), isBookmarked: z.boolean().optional() });

/** Bookmarking also adds the story to the learning queue. */
export const PATCH = privateRoute<IdContext>(async (request, { params }) => {
  const { id } = await params;
  const data = await readJson(request, patch);
  await db().$transaction(async (tx) => {
    const item = await tx.newsItem.update({ where: { id }, data: { ...data, ...(data.isRead === undefined ? {} : { readAt: data.isRead ? new Date() : null }) } });
    if (data.isBookmarked === true) {
      await tx.learningItem.upsert({
        where: { newsItemId: id }, update: {},
        create: { newsItemId: id, title: item.plainTitle, url: item.url, track: SAVED_TRACK, resourceType: guessResourceType(item.url), tags: item.toolTags, estimatedMinutes: 15 },
      });
    } else if (data.isBookmarked === false) {
      // Keep the learning item if it has been started or has notes.
      await tx.learningItem.deleteMany({ where: { newsItemId: id, status: "TO_LEARN", notes: "" } });
    }
  });
  return Response.json({ ok: true });
});
