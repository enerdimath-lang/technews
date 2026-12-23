import { NextResponse, type NextRequest } from "next/server";
import { isValidSessionToken, SESSION_COOKIE } from "@/lib/session";

/** These check their own credentials: a password, CRON_SECRET, INGEST_TOKEN or TELEGRAM_BOT_SECRET. */
const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/cron/daily-sync", "/api/ingest/note", "/api/webhooks/telegram"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.includes(pathname) || isValidSessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg).*)"] };
