import { z } from "zod";
import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { uuidParam } from "@/modules/outreach/n8nAuth";
import { setContactEmail } from "@/modules/outreach/service";

// The drafts are written again, and the AI service may write them.
export const maxDuration = 120;

/** Body {"workEmail"}. Adds an address to a contact that had none (or replaces it) and rewrites the drafts. */
export const PUT = privateRoute<IdContext>(async (request, { params }) => {
  const companyId = await uuidParam(params);
  const { workEmail } = await readJson(request, z.object({ workEmail: z.string().trim().min(3).max(254) }));
  return Response.json(await setContactEmail(companyId, workEmail));
});
