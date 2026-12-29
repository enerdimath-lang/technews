import { privateRoute } from "@/modules/shared/api";
import { rewriteLinkedInNotes } from "@/modules/outreach/service";

/** Writes the connection note and follow-up DM again, in the current wording, for everyone not yet sent a request. Emails are not changed. */
export const POST = privateRoute(async () => Response.json(await rewriteLinkedInNotes()));
