import { z } from "zod";
import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { CONNECTION_STATUS_KEYS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";

const patch = z.object({
  status: z.enum(CONNECTION_STATUS_KEYS).optional(),
  // LinkedIn itself allows 300 characters.
  note: z.string().trim().min(1).max(300).optional(),
  name: z.string().trim().max(100).optional(),
});

export const PATCH = privateRoute<IdContext>(async (request, { params }) => {
  const { id } = await params;
  const data = await readJson(request, patch);
  const current = await db().linkedInConnection.findUniqueOrThrow({ where: { id }, select: { sentAt: true } });
  // Any status past Draft means the request went out; the first such change records when.
  const sentAt = data.status === "DRAFT" ? { sentAt: null } : data.status && !current.sentAt ? { sentAt: new Date() } : {};
  await db().linkedInConnection.update({ where: { id }, data: { ...data, ...sentAt } });
  return Response.json({ ok: true });
});

export const DELETE = privateRoute<IdContext>(async (_request, { params }) => {
  await db().linkedInConnection.delete({ where: { id: (await params).id } });
  return Response.json({ ok: true });
});
