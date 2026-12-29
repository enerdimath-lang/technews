import { readJson } from "@/modules/shared/api";
import { n8nRoute } from "@/modules/outreach/n8nAuth";
import { markSent, markSentSchema } from "@/modules/outreach/service";

export const POST = n8nRoute(async (request) => Response.json(await markSent(await readJson(request, markSentSchema))));
