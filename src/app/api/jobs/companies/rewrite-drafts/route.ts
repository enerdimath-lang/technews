import { privateRoute } from "@/modules/shared/api";
import { rewriteReadyDrafts } from "@/modules/outreach/service";

// One set of drafts per company, which the AI service may write.
export const maxDuration = 300;

/** Writes again the drafts that break the current copy rules, for companies still waiting for approval. Drafts that pass are not touched. */
export const POST = privateRoute(async () => Response.json(await rewriteReadyDrafts()));
