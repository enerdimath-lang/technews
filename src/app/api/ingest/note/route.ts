import { z } from "zod";
import { ApiError, readJson, route } from "@/modules/shared/api";
import { saveNote } from "@/modules/news/capture";
import { bearerMatches } from "@/modules/shared/session";

export const maxDuration = 120;

const input = z.object({
  content: z.string().trim().min(1).max(50_000),
  url: z.url({ protocol: /^https?$/ }).optional(),
  source: z.string().trim().min(1).max(40).default("Mobile shortcut"),
});

export const POST = route(async (request) => {
  if (!bearerMatches(request, process.env.INGEST_TOKEN)) throw new ApiError(401, "Unauthorized");
  const { content, url, source } = await readJson(request, input);
  const note = await saveNote(url && !content.includes(url) ? `${content}\n${url}` : content, source);
  return Response.json({ id: note.id, title: note.title }, { status: 201 });
});
