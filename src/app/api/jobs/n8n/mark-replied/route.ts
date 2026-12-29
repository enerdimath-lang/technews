import { readJson } from "@/modules/shared/api";
import { n8nRoute } from "@/modules/outreach/n8nAuth";
import { markReplied, markRepliedSchema } from "@/modules/outreach/service";

/** {"fromEmail": "Sam <sam@acme.com>"} or {"companyId"}. Mail from anyone you did not email answers {"matched": false}. */
export const POST = n8nRoute(async (request) => Response.json(await markReplied(await readJson(request, markRepliedSchema))));
