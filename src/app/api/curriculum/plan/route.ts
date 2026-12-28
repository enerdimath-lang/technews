import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { PACE_KEYS } from "@/modules/growth/curriculum";

const input = z.object({
  pace: z.enum(PACE_KEYS).optional(),
  // IST calendar day the 16-week plan started; null clears it.
  startDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-28.").nullable().optional(),
});

/** Saves the study pace and the plan's start day. Fields that are left out stay as they are. */
export const PUT = privateRoute(async (request) => {
  const data = await readJson(request, input);
  if (data.startDay && (Number.isNaN(Date.parse(`${data.startDay}T00:00:00Z`)) || data.startDay > istDay())) throw new ApiError(400, "The start day cannot be in the future.");
  await db().studyPlan.upsert({ where: { id: "me" }, create: { id: "me", ...data }, update: data });
  return Response.json({ ok: true });
});
