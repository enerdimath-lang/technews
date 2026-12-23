import { ApiError, route } from "@/lib/api";
import { bearerMatches } from "@/lib/session";
import { runDailySync } from "@/lib/sync";

export const maxDuration = 300;

/** Vercel Cron calls this with "Authorization: Bearer CRON_SECRET". */
export const GET = route(async (request) => {
  if (!bearerMatches(request, process.env.CRON_SECRET)) throw new ApiError(401, "Unauthorized");
  const runs = await runDailySync();
  return Response.json({ runs }, { status: runs.some((r) => r.status === "FAILED") ? 500 : 200 });
});
