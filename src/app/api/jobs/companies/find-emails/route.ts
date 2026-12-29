import { privateRoute } from "@/modules/shared/api";
import { findMissingEmails } from "@/modules/outreach/service";

// A few page requests per company, then new drafts for each address found.
export const maxDuration = 300;

/** Looks again for a real, printed address for contacts saved for LinkedIn only. Nothing is guessed. */
export const POST = privateRoute(async () => Response.json(await findMissingEmails()));
