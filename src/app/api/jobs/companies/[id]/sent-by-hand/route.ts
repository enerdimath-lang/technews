import { privateRoute, type IdContext } from "@/modules/shared/api";
import { uuidParam } from "@/modules/outreach/n8nAuth";
import { markSentByHand } from "@/modules/outreach/service";

/** Records that the first email was sent from your own mail window, so the scheduler never sends it again. */
export const POST = privateRoute<IdContext>(async (_request, { params }) => Response.json(await markSentByHand(await uuidParam(params))));
