import { cookies } from "next/headers";
import { z } from "zod";
import { ApiError, readJson, route } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";
import { createSessionToken, secretMatches, SESSION_COOKIE, SESSION_DAYS } from "@/modules/shared/session";

const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60_000;

export const POST = route(async (request) => {
  const { password } = await readJson(request, z.object({ password: z.string().min(1).max(200) }));
  if (!process.env.ADMIN_PASSWORD || !process.env.SESSION_SECRET) {
    throw new ApiError(503, "Set ADMIN_PASSWORD and SESSION_SECRET in your environment first.");
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = new Date();
  await db().loginThrottle.deleteMany({ where: { resetAt: { lt: now } } });
  // Count the attempt before checking it, so parallel guesses cannot slip past the limit.
  const { failures } = await db().loginThrottle.upsert({
    where: { ip },
    create: { ip, failures: 1, resetAt: new Date(now.getTime() + WINDOW_MS) },
    update: { failures: { increment: 1 } },
  });
  if (failures > MAX_FAILURES) throw new ApiError(429, "Too many attempts. Try again in 15 minutes.");
  if (!secretMatches(password, process.env.ADMIN_PASSWORD)) throw new ApiError(401, "That password is not right.");

  await db().loginThrottle.deleteMany({ where: { ip } });
  (await cookies()).set(SESSION_COOKIE, createSessionToken(), {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86_400,
    secure: new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
  });
  return Response.json({ ok: true });
});
