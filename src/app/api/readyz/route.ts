import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";

export const dynamic = "force-dynamic";

/** Readiness: the database answers. Public, so it says only "ready" or "not ready" and never why. */
export async function GET(request: Request) {
  try {
    await db().$queryRaw`SELECT 1`;
    return Response.json({ status: "ready" }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    log.error("health.database_unreachable", { requestId: request.headers.get("x-request-id"), error });
    return Response.json({ status: "not ready" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
