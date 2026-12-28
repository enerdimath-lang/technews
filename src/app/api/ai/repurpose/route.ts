import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { draftRepurpose } from "@/modules/news/llm";

export const maxDuration = 120;

export const POST = privateRoute(async (request) => {
  const { id } = await readJson(request, z.object({ id: z.string().min(1) }));
  const item = await db().newsItem.findUniqueOrThrow({ where: { id } });
  try {
    return Response.json(await draftRepurpose({ plainTitle: item.plainTitle, summaryBullets: item.summaryBullets, actionableTip: item.actionableTip, url: item.url }));
  } catch (error) {
    log.error("repurpose.failed", { newsItemId: id, error });
    throw new ApiError(502, "The AI service did not answer. Try again in a minute.");
  }
});
