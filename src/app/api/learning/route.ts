import { z } from "zod";
import { ApiError, privateRoute, readJson } from "@/modules/shared/api";
import { RESOURCE_TYPE_KEYS } from "@/modules/shared/constants";
import { db } from "@/modules/shared/db";
import { safeUrl } from "@/modules/shared/text";

const input = z.object({
  title: z.string().trim().min(1, "Add a title.").max(200),
  url: z.string().trim().max(2000).optional(),
  track: z.string().trim().min(1).max(100),
  resourceType: z.enum(RESOURCE_TYPE_KEYS),
  tags: z.array(z.string().trim().min(1).max(40)).max(8),
  estimatedMinutes: z.number().int().min(5).max(600),
});

export const POST = privateRoute(async (request) => {
  const data = await readJson(request, input);
  const url = safeUrl(data.url);
  if (data.url && !url) throw new ApiError(400, "The link must start with http:// or https://");
  return Response.json(await db().learningItem.create({ data: { ...data, url } }), { status: 201 });
});
