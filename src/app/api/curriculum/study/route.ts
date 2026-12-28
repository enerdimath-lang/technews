import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { MODULE_IDS } from "@/modules/growth/curriculum";

const input = z.object({ moduleId: z.enum(MODULE_IDS), minutes: z.number().int().min(1).max(600) });

/** Logs one finished run of the study timer against a curriculum module. */
export const POST = privateRoute(async (request) => {
  const { moduleId, minutes } = await readJson(request, input);
  await db().studySession.create({ data: { day: istDay(), minutes, moduleId } });
  return Response.json({ ok: true }, { status: 201 });
});
