import { privateRoute } from "@/modules/shared/api";
import { runDailySync } from "@/modules/shared/sync";

export const maxDuration = 300;

/** The "Refresh now" button. */
export const POST = privateRoute(async () => Response.json({ runs: await runDailySync() }));
