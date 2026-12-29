import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { uuidParam } from "@/modules/outreach/n8nAuth";
import { linkedinSchema, setLinkedInProgress } from "@/modules/outreach/service";

/** {"status": "connection_sent" | "connected" | "dm_sent" | "replied" | "pending"} */
export const PATCH = privateRoute<IdContext>(async (request, { params }) => Response.json(await setLinkedInProgress(await uuidParam(params), (await readJson(request, linkedinSchema)).status)));
