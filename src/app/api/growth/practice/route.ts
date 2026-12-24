import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { DRILL_SECONDS } from "@/modules/shared/constants";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";

const input = z.object({
  promptId: z.string().trim().min(1).max(60),
  prompt: z.string().trim().min(1).max(400),
  seconds: z.number().int().min(1).max(DRILL_SECONDS),
  transcript: z.string().trim().max(10_000).default(""),
});

/** One finished speaking drill. It counts toward this week's active practice days. */
export const POST = privateRoute(async (request) => {
  const data = await readJson(request, input);
  await db().practiceSession.create({ data: { ...data, day: istDay() } });
  return Response.json({ ok: true }, { status: 201 });
});
