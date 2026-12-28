import { cookies } from "next/headers";
import { privateRoute } from "@/modules/shared/api";
import { SESSION_COOKIE } from "@/modules/shared/session";

export const POST = privateRoute(async () => {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
});
