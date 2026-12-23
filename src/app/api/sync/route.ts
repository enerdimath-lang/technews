import { privateRoute } from "@/lib/api";
import { runDailySync } from "@/lib/sync";

export const maxDuration = 300;

/** The "Refresh now" button. */
export const POST = privateRoute(async () => Response.json({ runs: await runDailySync() }));
