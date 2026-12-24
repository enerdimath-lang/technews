import { z } from "zod";
import { privateRoute, readJson } from "@/modules/shared/api";
import { saveNote } from "@/modules/news/capture";

export const maxDuration = 120;

export const POST = privateRoute(async (request) => {
  const { content } = await readJson(request, z.object({ content: z.string().trim().min(1, "Paste something first.").max(50_000) }));
  return Response.json(await saveNote(content, "Quick paste"), { status: 201 });
});
