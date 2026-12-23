import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "radar_session";
export const SESSION_DAYS = 30;

/** Constant-time comparison. An unset secret never matches. */
export function secretMatches(given: string | null | undefined, expected: string | undefined) {
  if (!given || !expected) return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export function bearerMatches(request: Request, expected: string | undefined) {
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") && secretMatches(header.slice(7), expected);
}

function sign(payload: string) {
  const { SESSION_SECRET, ADMIN_PASSWORD } = process.env;
  if (!SESSION_SECRET || !ADMIN_PASSWORD) return null;
  // Including the password means changing it signs out every device.
  return createHmac("sha256", `${SESSION_SECRET}:${ADMIN_PASSWORD}`).update(payload).digest("base64url");
}

export function createSessionToken(now = Date.now()) {
  const expires = String(now + SESSION_DAYS * 86_400_000);
  const signature = sign(expires);
  if (!signature) throw new Error("SESSION_SECRET and ADMIN_PASSWORD must be set.");
  return `${expires}.${signature}`;
}

export function isValidSessionToken(token: string | undefined, now = Date.now()) {
  const [expires, signature] = (token ?? "").split(".");
  if (!expires || !signature || !(Number(expires) > now)) return false;
  return secretMatches(signature, sign(expires) ?? undefined);
}
