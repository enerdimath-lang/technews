import { n8nRoute } from "@/modules/outreach/n8nAuth";
import { dueSends } from "@/modules/outreach/service";

/**
 * The emails to send now. Two per call by default: with the workflow's 3 to 8 minute pause
 * between them, one 15-minute run always finishes before the next one starts.
 */
export const GET = n8nRoute(async (request) => {
  const limit = Math.min(Math.max(Math.floor(Number(new URL(request.url).searchParams.get("limit"))) || 2, 1), 5);
  return Response.json(await dueSends(limit));
});
