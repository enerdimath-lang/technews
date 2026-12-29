import { n8nRoute } from "@/modules/outreach/n8nAuth";
import { autoEnrichWaiting } from "@/modules/outreach/service";

export const maxDuration = 300;

/** Workflow 02 calls this first: the app reads the YC page and the company website itself. ?limit= defaults to 25. */
export const POST = n8nRoute(async (request) => {
  const limit = Math.min(Math.max(Math.floor(Number(new URL(request.url).searchParams.get("limit"))) || 25, 1), 40);
  return Response.json(await autoEnrichWaiting(limit));
});
