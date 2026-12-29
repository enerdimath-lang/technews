import { privateRoute } from "@/modules/shared/api";
import { autoEnrichWaiting } from "@/modules/outreach/service";

// Up to 40 companies: a few page requests each, then the drafts, which the AI service may write.
export const maxDuration = 300;

/** The "Auto-enrich waiting companies" button: finds founders and addresses from public pages, with no paid lookup. */
export const POST = privateRoute(async () => Response.json(await autoEnrichWaiting(40)));
