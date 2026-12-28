import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";

const line = z.string().trim().max(300);

/** Saves today's three accountability lines. The day is always today in India, so past days cannot be edited. */
export const PUT = privateRoute(async (request) => {
  const data = await readJson(request, z.object({ priority: line, decision: line, promise: line }));
  const day = istDay();
  await db().dailyLog.upsert({ where: { day }, create: { day, ...data }, update: data });
  return Response.json({ ok: true, day });
});
