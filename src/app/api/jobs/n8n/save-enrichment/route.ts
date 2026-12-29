import { readJson } from "@/modules/shared/api";
import { n8nRoute } from "@/modules/outreach/n8nAuth";
import { enrichmentSchema, saveEnrichment } from "@/modules/outreach/service";

// The drafts may be written by the AI service.
export const maxDuration = 120;

export const POST = n8nRoute(async (request) => Response.json(await saveEnrichment(await readJson(request, enrichmentSchema))));
