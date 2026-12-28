import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { ITEM_IDS } from "@/modules/growth/curriculum";

const input = z.object({ itemId: z.string().max(80), done: z.boolean() });

/** Ticks or unticks one topic or assignment of the curriculum. Safe to repeat. */
export const PUT = privateRoute(async (request) => {
  const { itemId, done } = await readJson(request, input);
  if (!ITEM_IDS.has(itemId)) throw new ApiError(400, "That curriculum item does not exist.");
  if (done) await db().curriculumProgress.upsert({ where: { itemId }, create: { itemId }, update: {} });
  else await db().curriculumProgress.deleteMany({ where: { itemId } });
  return Response.json({ ok: true });
});
