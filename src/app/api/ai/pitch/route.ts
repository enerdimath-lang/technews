import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/lib/api";
import { db } from "@/lib/db";
import { draftPitch } from "@/lib/ingestors/llmProcessor";

export const maxDuration = 120;

export const POST = privateRoute(async (request) => {
  const { id } = await readJson(request, z.object({ id: z.string().min(1) }));
  const item = await db().opportunity.findUniqueOrThrow({ where: { id } });
  try {
    return Response.json(await draftPitch({ title: item.title, company: item.company, description: item.description, skillsMatched: item.skillsMatched }));
  } catch (error) {
    console.error("pitch failed", error);
    throw new ApiError(502, "The AI service did not answer. Try again in a minute.");
  }
});
