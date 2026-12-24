import { ApiError, route } from "@/modules/shared/api";
import { buildMorningBrief, sendMorningBrief } from "@/modules/shared/morningBrief";
import { bearerMatches } from "@/modules/shared/session";

export const maxDuration = 60;

/**
 * Vercel Cron calls this at 8:00 AM IST with "Authorization: Bearer CRON_SECRET".
 * Add ?dry=1 to see the text without sending it. It sends once per day; add ?force=1 to send again. Telegram and the webhook are
 * each skipped when their settings are missing, so the route works before either is set up.
 */
export const GET = route(async (request) => {
  if (!bearerMatches(request, process.env.CRON_SECRET)) throw new ApiError(401, "Unauthorized");
  const query = new URL(request.url).searchParams;
  if (query.get("dry") === "1") return Response.json({ telegram: "skipped", webhook: "skipped", ...(await buildMorningBrief()) });
  const result = await sendMorningBrief(query.get("force") === "1");
  return Response.json(result, { status: result.telegram === "failed" || result.webhook === "failed" ? 502 : 200 });
});
