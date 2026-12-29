import { readJson } from "@/modules/shared/api";
import { n8nRoute } from "@/modules/outreach/n8nAuth";
import { ingestLeads, ingestSchema } from "@/modules/outreach/service";

// Up to twenty DNS and homepage checks run here, five at a time.
export const maxDuration = 120;

/** n8n posts the day's companies: {"leads":[{companyName, websiteUrl, roleTitle, location, description, ...}]}. */
export const POST = n8nRoute(async (request) => {
  const { leads } = await readJson(request, ingestSchema);
  return Response.json(await ingestLeads(leads));
});
