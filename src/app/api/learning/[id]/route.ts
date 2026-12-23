import { z } from "zod";
import { privateRoute, readJson, type IdContext } from "@/lib/api";
import { LEARNING_STATUS_KEYS } from "@/lib/constants";
import { istDay } from "@/lib/dates";
import { db } from "@/lib/db";

const patch = z.object({
  status: z.enum(LEARNING_STATUS_KEYS).optional(),
  notes: z.string().max(50_000).optional(),
  focusToday: z.literal(true).optional(),
});

export const PATCH = privateRoute<IdContext>(async (request, { params }) => {
  const { id } = await params;
  const { focusToday, ...data } = await readJson(request, patch);
  const completedAt = data.status ? { completedAt: data.status === "COMPLETED" ? new Date() : null } : {};
  await db().$transaction([
    ...(focusToday ? [db().learningItem.updateMany({ where: { focusDay: istDay() }, data: { focusDay: null } })] : []),
    db().learningItem.update({ where: { id }, data: { ...data, ...completedAt, ...(focusToday ? { focusDay: istDay() } : {}) } }),
  ]);
  return Response.json({ ok: true });
});

export const DELETE = privateRoute<IdContext>(async (_request, { params }) => {
  await db().learningItem.delete({ where: { id: (await params).id } });
  return Response.json({ ok: true });
});
