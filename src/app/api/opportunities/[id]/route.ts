import { z } from "zod";
import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { OPPORTUNITY_STATUS_KEYS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";

export const PATCH = privateRoute<IdContext>(async (request, { params }) => {
  const { id } = await params;
  const { status } = await readJson(request, z.object({ status: z.enum(OPPORTUNITY_STATUS_KEYS) }));
  const current = await db().opportunity.findUniqueOrThrow({ where: { id }, select: { status: true, appliedAt: true } });
  const now = new Date();
  await db().opportunity.update({
    where: { id },
    data: {
      status,
      // The follow-up clock starts when something is first sent, and restarts if it is sent again after being moved back.
      ...(status === "APPLIED" && (current.status !== "APPLIED" || !current.appliedAt) ? { appliedAt: now, followedUpAt: null } : {}),
      // Going straight to a follow-up or an interview still means an application went out.
      ...(status === "FOLLOW_UP" ? { followedUpAt: now, appliedAt: current.appliedAt ?? now } : {}),
      ...(status === "INTERVIEWING" && !current.appliedAt ? { appliedAt: now } : {}),
      ...(status === "NEW" || status === "SAVED" ? { appliedAt: null, followedUpAt: null } : {}),
    },
  });
  return Response.json({ ok: true });
});
