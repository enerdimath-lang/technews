import { z } from "zod";
import { privateRoute, readJson, type IdContext } from "@/lib/api";
import { OPPORTUNITY_STATUS_KEYS } from "@/lib/constants";
import { db } from "@/lib/db";

export const PATCH = privateRoute<IdContext>(async (request, { params }) => {
  const { status } = await readJson(request, z.object({ status: z.enum(OPPORTUNITY_STATUS_KEYS) }));
  await db().opportunity.update({ where: { id: (await params).id }, data: { status } });
  return Response.json({ ok: true });
});
