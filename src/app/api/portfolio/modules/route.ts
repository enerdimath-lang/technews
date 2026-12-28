import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { MASTERY_IDS } from "@/modules/portfolio/projectModules";

const input = z.object({ itemId: z.string().max(120), done: z.boolean() });

/** Marks one module of a project walkthrough as understood, or clears the mark. Safe to repeat. */
export const PUT = privateRoute(async (request) => {
  const { itemId, done } = await readJson(request, input);
  if (!MASTERY_IDS.has(itemId)) throw new ApiError(400, "That project module does not exist.");
  // Stored beside the curriculum ticks: same shape, and the "pm:" prefix keeps the two apart.
  if (done) await db().curriculumProgress.upsert({ where: { itemId }, create: { itemId }, update: {} });
  else await db().curriculumProgress.deleteMany({ where: { itemId } });
  return Response.json({ ok: true });
});
