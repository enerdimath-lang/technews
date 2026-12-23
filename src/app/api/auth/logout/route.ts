import { cookies } from "next/headers";
import { privateRoute } from "@/lib/api";
import { SESSION_COOKIE } from "@/lib/session";

export const POST = privateRoute(async () => {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
});
