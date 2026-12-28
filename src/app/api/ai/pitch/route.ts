import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { draftPitch } from "@/modules/opportunities/pitch";
import { getResumeSummary } from "@/modules/portfolio/data";
import { TARGET_SOURCE, targetById } from "@/integrations/target-startups";

export const maxDuration = 120;

export const POST = privateRoute(async (request) => {
  const { id } = await readJson(request, z.object({ id: z.string().min(1) }));
  const [item, resumeSummary] = await Promise.all([db().opportunity.findUniqueOrThrow({ where: { id } }), getResumeSummary()]);
  try {
    return Response.json(await draftPitch({ ...item, target: item.source === TARGET_SOURCE ? targetById(item.id) : null }, resumeSummary));
  } catch (error) {
    log.error("pitch.failed", { opportunityId: id, error });
    throw new ApiError(502, "The AI service did not answer. Try again in a minute.");
  }
});
