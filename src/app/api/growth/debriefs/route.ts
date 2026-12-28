import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { istDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";

const note = z.string().trim().max(2000).default("");
const input = z.object({
  company: z.string().trim().min(1, "Add the company or client.").max(120),
  callDay: z.iso.date().optional(),
  wentWell: note, hesitated: note, betterAnswer: note,
});

export const POST = privateRoute(async (request) => {
  const { callDay = istDay(), ...data } = await readJson(request, input);
  if (callDay > istDay()) throw new ApiError(400, "The call date cannot be in the future.");
  if (!data.wentWell && !data.hesitated && !data.betterAnswer) throw new ApiError(400, "Write at least one line about the call.");
  const row = await db().debrief.create({ data: { ...data, callDay } });
  return Response.json({ id: row.id }, { status: 201 });
});
