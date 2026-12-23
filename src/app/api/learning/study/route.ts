import { z } from "zod";
import { privateRoute, readJson } from "@/lib/api";
import { istDay } from "@/lib/dates";
import { db } from "@/lib/db";

export const POST = privateRoute(async (request) => {
  const { minutes, learningItemId } = await readJson(request, z.object({ minutes: z.number().int().min(1).max(600), learningItemId: z.string().optional() }));
  // The item may have been deleted while the timer ran; the minutes still count.
  const item = learningItemId ? await db().learningItem.findUnique({ where: { id: learningItemId } }) : null;
  await db().studySession.create({ data: { day: istDay(), minutes, learningItemId: item?.id } });
  if (item?.status === "TO_LEARN") await db().learningItem.update({ where: { id: item.id }, data: { status: "IN_PROGRESS" } });
  return Response.json({ ok: true }, { status: 201 });
});
