import { z } from "zod";
import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { LEARNING_STATUS_KEYS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";

const patch = z.object({
  status: z.enum(LEARNING_STATUS_KEYS).optional(),
  notes: z.string().max(50_000).optional(),
});

export const PATCH = privateRoute<IdContext>(async (request, { params }) => {
  const data = await readJson(request, patch);
  const completedAt = data.status ? { completedAt: data.status === "COMPLETED" ? new Date() : null } : {};
  await db().learningItem.update({ where: { id: (await params).id }, data: { ...data, ...completedAt } });
  return Response.json({ ok: true });
});

export const DELETE = privateRoute<IdContext>(async (_request, { params }) => {
  await db().learningItem.delete({ where: { id: (await params).id } });
  return Response.json({ ok: true });
});
