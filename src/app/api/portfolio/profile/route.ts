import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";

/** The resume summary that every pitch is written from. */
export const PUT = privateRoute(async (request) => {
  const { resumeSummary } = await readJson(request, z.object({ resumeSummary: z.string().trim().min(40, "Write at least two sentences.").max(3000) }));
  await db().profile.upsert({ where: { id: "me" }, create: { id: "me", resumeSummary }, update: { resumeSummary } });
  return Response.json({ ok: true });
});
