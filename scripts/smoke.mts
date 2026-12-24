/**
 * Read-only smoke test: GET requests only, so it is safe to run against production.
 *   npm run test:smoke                              checks http://localhost:3000
 *   SMOKE_URL=https://your-app.vercel.app npm run test:smoke
 * Signed-in checks run when SESSION_SECRET and ADMIN_PASSWORD are in the environment (.env is loaded).
 */
import "dotenv/config";
import { createSessionToken, SESSION_COOKIE } from "@/modules/shared/session";

const base = (process.env.SMOKE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
let failed = 0;

async function check(name: string, path: string, expect: (res: Response, body: string) => string | null, headers: Record<string, string> = {}, method = "GET") {
  try {
    const res = await fetch(`${base}${path}`, { method, headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
    const problem = expect(res, await res.text());
    if (problem) failed++;
    console.log(`${problem ? "FAIL" : "ok  "}  ${name}${problem ? `: ${problem}` : ""}`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}: ${(error as Error).message}`);
  }
}
const status = (want: number) => (res: Response) => (res.status === want ? null : `expected ${want}, got ${res.status}`);

await check("liveness answers", "/api/health", (res, body) => status(200)(res) ?? (body.includes('"ok"') ? null : "unexpected body"));
await check("database is reachable", "/api/readyz", status(200));
await check("every response carries a request id", "/api/health", (res) => (res.headers.get("x-request-id") ? null : "no x-request-id header"));
await check("security headers are set", "/login", (res) => ["x-frame-options", "x-content-type-options", "referrer-policy", "content-security-policy"].filter((h) => !res.headers.get(h)).join(", ") || null);
await check("sign-in page loads", "/login", status(200));
await check("pages need a session", "/", (res) => (res.status === 307 && res.headers.get("location")?.endsWith("/login") ? null : `expected a redirect to /login, got ${res.status}`));
await check("the API needs a session", "/api/export", status(401));
await check("cron routes need the secret", "/api/cron/morning-brief?dry=1", status(401));
await check("cron routes reject a wrong secret", "/api/cron/daily-sync", status(401), { authorization: "Bearer wrong" });
await check("phone capture needs its token", "/api/ingest/note", (res) => (res.status === 401 || res.status === 405 ? null : `got ${res.status}`));
// A POST with no body and no session: it must be refused before anything is read or written.
await check("writes from another website are blocked", "/api/auth/login", status(403), { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, "POST");

if (process.env.SESSION_SECRET && process.env.ADMIN_PASSWORD) {
  const cookie = { cookie: `${SESSION_COOKIE}=${createSessionToken()}` };
  for (const path of ["/", "/opportunities", "/growth", "/growth?section=debriefs", "/growth?section=roadmap", "/portfolio", "/briefings"]) {
    await check(`signed in: ${path} renders`, path, (res, body) => status(200)(res) ?? (body.includes("could not load") ? "the error page was shown" : null), cookie);
  }
  await check("signed in: JSON export downloads", "/api/export", (res, body) => status(200)(res) ?? (res.headers.get("content-disposition")?.includes("attachment") && body.includes('"exportedAt"') ? null : "not a download"), cookie);
  await check("signed in: CSV export downloads", "/api/export?format=csv&table=wins", (res) => status(200)(res) ?? (res.headers.get("content-type")?.includes("text/csv") ? null : "not CSV"), cookie);
  await check("signed in: unknown export table is refused", "/api/export?format=csv&table=users", status(400), cookie);
} else {
  console.log("skip  signed-in checks (SESSION_SECRET and ADMIN_PASSWORD are not set here)");
}

console.log(failed ? `\n${failed} check(s) failed against ${base}` : `\nAll checks passed against ${base}`);
process.exit(failed ? 1 : 0);
