import { NextResponse, type NextRequest } from "next/server";
import { isCrossSiteWrite, requestIdFrom } from "@/modules/shared/requestGuard";
import { isValidSessionToken, SESSION_COOKIE } from "@/modules/shared/session";

/** These check their own secret (CRON_SECRET, INGEST_TOKEN or TELEGRAM_BOT_SECRET) and are called by machines, not browsers. */
const TOKEN_PATHS = ["/api/cron/daily-sync", "/api/cron/morning-brief", "/api/ingest/note", "/api/webhooks/telegram"];
/** Called by n8n, which sends the shared secret in X-N8N-SECRET. Each route checks it. */
const N8N_PREFIX = "/api/jobs/n8n/";
const isTokenPath = (pathname: string) => TOKEN_PATHS.includes(pathname) || pathname.startsWith(N8N_PREFIX);
/**
 * Open to everyone: the sign-in form, the two health checks, which reveal nothing, and the public
 * portfolio page, which answers 404 unless PORTFOLIO_PUBLIC_URL points at it.
 */
const OPEN_PATHS = ["/login", "/api/auth/login", "/api/health", "/api/readyz", "/p"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestId = requestIdFrom(request.headers);
  const tagged = (response: NextResponse) => {
    response.headers.set("x-request-id", requestId);
    return response;
  };
  const isApi = pathname.startsWith("/api/");

  if (!isTokenPath(pathname) && isCrossSiteWrite(request.method, request.headers)) {
    return tagged(NextResponse.json({ error: "This request came from another website and was blocked." }, { status: 403 }));
  }
  if (isTokenPath(pathname) || OPEN_PATHS.includes(pathname) || isValidSessionToken(request.cookies.get(SESSION_COOKIE)?.value)) {
    // Routes read the id from the request, so one id links the response header to the log lines.
    const headers = new Headers(request.headers);
    headers.set("x-request-id", requestId);
    return tagged(NextResponse.next({ request: { headers } }));
  }
  if (isApi) return tagged(NextResponse.json({ error: "Please sign in again." }, { status: 401 }));
  return tagged(NextResponse.redirect(new URL("/login", request.url)));
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|manifest.json|icon-192.png|icon-512.png|icon-maskable-512.png|apple-touch-icon.png).*)"] };
