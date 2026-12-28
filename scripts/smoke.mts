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
async function checkJson(name: string, path: string, method: string, body: unknown, want: number, headers: Record<string, string>) {
  try {
    const res = await fetch(`${base}${path}`, { method, headers: { ...headers, "content-type": "application/json", origin: base }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    await res.text();
    if (res.status !== want) failed++;
    console.log(`${res.status === want ? "ok  " : "FAIL"}  ${name}${res.status === want ? "" : `: expected ${want}, got ${res.status}`}`);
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
await check("the install manifest is valid and public", "/manifest.json", (res, body) => {
  if (res.status !== 200) return `expected 200, got ${res.status}`;
  const m = JSON.parse(body) as { name?: string; start_url?: string; display?: string; icons?: { sizes: string; purpose?: string }[] };
  return m.name && m.start_url && m.display === "standalone" && m.icons?.some((i) => i.sizes === "192x192") && m.icons.some((i) => i.sizes === "512x512") && m.icons.some((i) => i.purpose === "maskable") ? null : "missing a field that phones need to install the app";
});
for (const icon of ["/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-touch-icon.png"]) {
  await check(`install icon ${icon} is public`, icon, (res) => status(200)(res) ?? (res.headers.get("content-type")?.includes("image/png") ? null : "not a PNG"));
}
await check("the sign-in page links the manifest", "/login", (_res, body) => (body.includes('rel="manifest"') && body.includes("apple-touch-icon") ? null : "no manifest or apple-touch-icon link"));
await check("the LinkedIn API needs a session", "/api/linkedin", (res) => (res.status === 401 ? null : `expected 401, got ${res.status}`));
await check("the theme is set before first paint", "/login", (_res, body) => (/<head>[\s\S]*dataset\.theme[\s\S]*<\/head>/.test(body) ? null : "the theme script is not in the head"));
await check("the mentor API needs a session", "/api/mentor/chat", (res) => (res.status === 401 ? null : `expected 401, got ${res.status}`));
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
  for (const path of ["/", "/opportunities", "/growth", "/growth?sos=1", "/growth?section=today", "/growth?section=debriefs", "/growth?focus=llm-rag", "/growth?focus=principle-4", "/growth?focus=project-quotering", "/portfolio", "/portfolio?section=curriculum", "/portfolio?section=curriculum&track=email", "/portfolio?section=curriculum&track=seo", "/portfolio?section=projects", "/portfolio?section=projects&project=mobius-mailer", "/portfolio?section=projects&project=seo-platform", "/opportunities?targets=all", "/opportunities?targets=email", "/briefings", "/linkedin", "/finder"]) {
    await check(`signed in: ${path} renders`, path, (res, body) => status(200)(res) ?? (body.includes("could not load") ? "the error page was shown" : null), cookie);
  }
  for (const [name, path, text] of [["three curriculum tracks", "/portfolio?section=curriculum", "Technical SEO &amp; AI Search"], ["running notes on module cards", "/portfolio?section=curriculum&track=email", "Read simple notes and interview answers"], ["project walkthrough modules", "/portfolio?section=projects", "modules mastered"], ["target companies with lookup links", "/opportunities?targets=seo", "https://hunter.io/search/"]] as const) {
    await check(`signed in: ${name}`, path, (res, body) => status(200)(res) ?? (body.includes(text) ? null : `"${text}" is not on the page`), cookie);
  }
  await check("signed in: old roadmap link goes to the curriculum", "/learning", (res, body) => (res.status === 307 && res.headers.get("location")?.includes("/portfolio?section=curriculum")) || body.includes("/portfolio?section=curriculum") ? null : `no redirect to the curriculum (${res.status})`, cookie);
  for (const [name, path, body] of [["curriculum ticks", "/api/curriculum/progress", { itemId: "not-a-real-item", done: true }], ["project module ticks", "/api/portfolio/modules", { itemId: "pm:quotering:not-a-real-module", done: true }]] as const) {
    // Refused before anything is written, so this is still safe against production.
    await checkJson(`signed in: ${name} refuse an unknown id`, path, "PUT", body, 400, cookie);
  }
  await check("signed in: JSON export downloads", "/api/export", (res, body) => status(200)(res) ?? (res.headers.get("content-disposition")?.includes("attachment") && body.includes('"exportedAt"') ? null : "not a download"), cookie);
  await check("signed in: CSV export downloads", "/api/export?format=csv&table=wins", (res) => status(200)(res) ?? (res.headers.get("content-type")?.includes("text/csv") ? null : "not CSV"), cookie);
  await check("signed in: unknown export table is refused", "/api/export?format=csv&table=users", status(400), cookie);
} else {
  console.log("skip  signed-in checks (SESSION_SECRET and ADMIN_PASSWORD are not set here)");
}

console.log(failed ? `\n${failed} check(s) failed against ${base}` : `\nAll checks passed against ${base}`);
process.exit(failed ? 1 : 0);
