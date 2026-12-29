import { privateRoute, readJson, type IdContext } from "@/modules/shared/api";
import { uuidParam } from "@/modules/outreach/n8nAuth";
import { messagePatchSchema, updateMessage } from "@/modules/outreach/service";

/** Edit a draft, attach a Loom link, or retry a failed email. */
export const PATCH = privateRoute<IdContext>(async (request, { params }) => Response.json(await updateMessage(await uuidParam(params), await readJson(request, messagePatchSchema))));
