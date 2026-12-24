/** Checks that run in the proxy, before any route or page. Pure functions, so they are easy to test. */

type Headers = { get(name: string): string | null };

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * True when a browser on another website is trying to change data here.
 * The session cookie is SameSite=Lax, which already stops this in current
 * browsers; this is a second lock that does not depend on cookie behaviour.
 * Requests from scripts (curl, the Telegram bot) send neither header and pass:
 * they carry no cookie, so the route's own credential check is what matters.
 */
export function isCrossSiteWrite(method: string, headers: Headers) {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  const site = headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = headers.get("origin");
  if (!origin) return false;
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(",")[0]!.trim();
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/** Keeps an id set by a load balancer when it is well-formed; otherwise makes a new one. */
export const requestIdFrom = (headers: Headers) => {
  const given = headers.get("x-request-id");
  return given && REQUEST_ID.test(given) ? given : crypto.randomUUID();
};
