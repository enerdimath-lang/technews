import { n8nRoute } from "@/modules/outreach/n8nAuth";
import { pendingEnrichment } from "@/modules/outreach/service";

/** Companies that still need a contact, for the enrichment workflow. ?limit= defaults to 20. */
export const GET = n8nRoute(async (request) => {
  const limit = Math.min(Math.max(Math.floor(Number(new URL(request.url).searchParams.get("limit"))) || 20, 1), 50);
  return Response.json({ companies: await pendingEnrichment(limit) });
});
