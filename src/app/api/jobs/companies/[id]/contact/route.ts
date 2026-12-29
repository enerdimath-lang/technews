import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { uuidParam } from "@/modules/outreach/n8nAuth";
import { enrichmentSchema, saveEnrichment } from "@/modules/outreach/service";

// The drafts may be written by the AI service.
export const maxDuration = 120;

/** Add the decision maker by hand, for a company n8n found no contact for. The drafts are written the same way. */
export const POST = privateRoute<IdContext>(async (request, { params }) => {
  const companyId = await uuidParam(params);
  const { contact } = await readJson(request, enrichmentSchema.pick({ contact: true }));
  return Response.json(await saveEnrichment({ companyId, contact }));
});
