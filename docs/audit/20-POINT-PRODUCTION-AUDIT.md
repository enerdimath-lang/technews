# 20-point production audit

Audited 24 December 2026. The app is a single-user Next.js + Prisma/PostgreSQL project (`src/app`, `src/modules`), so "frontend/backend" in the checklist maps to pages and API routes in one codebase. There is no Twilio, Stripe, Redis or SMTP here; those points were judged against what the app does use (Telegram, cron, RSS/job feeds, an OpenAI-compatible LLM).

Result after fixes: **0 CRITICAL, 17 PASS, 3 WARN.** Verified with `npm run typecheck`, `npm run lint`, `npm test` (43 pass), `npm run build`, and `npm run test:smoke` (21 of 21) against a locally started production build.

| # | Area | Before | After | What was found and done |
|---|------|--------|-------|-------------------------|
| 1 | Tenant isolation / IDOR | PASS | PASS | One user, no tenants. All 27 API routes are behind `privateRoute` or their own secret; pages also call `requirePageSession`. |
| 2 | Auth, session, CSRF | WARN | PASS | Cookie is HttpOnly, SameSite=Lax, Secure on HTTPS, HMAC-signed, 30 days; login is throttled in the database. **Fixed:** the proxy now also blocks state-changing requests from other websites (`Sec-Fetch-Site` / `Origin`), so CSRF protection no longer rests on the cookie flag alone. |
| 3 | Webhooks and public endpoints | WARN | PASS | Telegram, ingest and cron secrets are compared in constant time. **Fixed:** request bodies are capped at 512 KB (413 above that); they were unbounded. |
| 4 | Input validation, injection, XSS, SSRF | PASS | WARN | Zod on every route, Prisma parameters only, URLs pass `safeUrl`, link previews refuse private addresses. **Fixed:** the private-address check now runs inside the socket's own DNS lookup, so the address checked is the address connected to (closes a DNS-rebinding gap). **Open:** the CSP has no `script-src`; see below. |
| 5 | Secrets and PII leakage | WARN | PASS | No secrets in git or in the browser bundle; 500 responses are generic. **Fixed:** every log line and every stored sync error is passed through `redact()`, which removes configured secret values. |
| 6 | N+1 and slow queries | PASS | PASS | Page queries run in `Promise.all`. Two repair loops update row by row but are bounded (20 rows) and run once a day. |
| 7 | Indexes | WARN | PASS | **Fixed:** added indexes on `Opportunity.appliedAt`, `Opportunity.createdAt` and `NewsItem.createdAt` (weekly scoreboard, retention, ingest lookups). |
| 8 | Pooling and timeouts | WARN | PASS | Pool of 5 with a connect timeout. **Fixed:** 30 s driver query timeout and idle timeout; LLM calls cut to 35 s x 3 tries so they fit the 120 s route limit; feed responses capped at 30 MB. |
| 9 | Unbounded payloads / growth | WARN | PASS | Lists are paginated or capped. **Fixed:** nothing ever deleted old rows; a retention step now removes untouched listings and unsaved stories after `RETENTION_DAYS` (default 180, 0 = off). Export still loads everything by design. |
| 10 | Caching and rate limiting | PASS | PASS | Login throttle is database-backed, so it works across instances. Pages are per-user and dynamic; no shared cache needed at this size. |
| 11 | Idempotency | WARN | PASS | Stories and listings are unique by URL. **Fixed:** POSTs are no longer retried by default (a timed-out Telegram send could arrive twice), and the morning brief sends at most once per India day (`?force=1` to override). |
| 12 | Retry and dead-letter handling | WARN | PASS | There is no queue; each run is recorded in `CronRunLog`. **Fixed:** a crashed run stayed `RUNNING` forever; it is now marked `FAILED` on the next attempt. |
| 13 | Graceful shutdown | WARN | PASS | **Fixed:** the worker handles SIGTERM/SIGINT, stops the schedule, waits for in-flight jobs and closes the database. Vercel functions need nothing. |
| 14 | Vendor resilience | PASS | PASS | Each source fails alone (`allSettled`); LLM failure falls back to keyword rules; 429 honours `Retry-After`. No circuit breaker, which is fine at one run a day. |
| 15 | Cron locking | WARN | PASS | **Fixed:** the "already running" check was read-then-write. It now runs under a PostgreSQL advisory lock; 6 parallel claims produced exactly 1 winner in a live test. |
| 16 | Bundle size | WARN | PASS | **Fixed:** the news card pulled the HTML-entity table and tip rules into the browser; the talking-point fallback is now computed on the server. |
| 17 | Loading, empty, error states | WARN | PASS | Skeletons, empty states and a tab-level error page existed. **Fixed:** added `global-error.tsx` for failures in the root layout. |
| 18 | Forms and double submit | PASS | PASS | Buttons disable while a request runs; server validation messages are shown under the form. |
| 19 | Responsive and accessibility | WARN | PASS | Labels, focus rings, native dialogs, mobile tab bar. **Fixed:** skip-to-content link; the Export menu closes on Escape, on an outside click and after a download. Colour contrast was not measured with a tool. |
| 20 | Deployment and observability | WARN | WARN | **Fixed:** `/api/health`, `/api/readyz`, `X-Request-Id` on every response and in error logs, JSON logs, `npm run test:smoke`. **Open:** the new multi-stage, non-root `Dockerfile` has not been built (Docker was not running on this machine). |

## Still open

1. **Dependency advisories (WARN, not fixed).** `npm audit` reports 4 high-severity issues, all inside the Prisma CLI's own dependencies (`effect`, `mysql2`). They are not reachable at runtime with PostgreSQL. The fix is Prisma 8, a breaking upgrade.
2. **CSP `script-src`** (point 4, WARN, deliberately not changed). A strict policy needs a per-request nonce on every script. A mistake there stops the whole app from running in the browser, and this audit had no browser to confirm it in, only HTTP checks. The existing policy still blocks framing, plugins, foreign form targets and `<base>` hijacking, and React escapes all feed text.
3. **Login limit trusts `X-Forwarded-For`** (point 2): correct on Vercel; when self-hosting the proxy must overwrite that header (README says so).
4. **Dockerfile not built** (point 20): Docker was not running on the audit machine.
5. **Not checked by hand in a browser:** the audit used type checks, unit tests, a production build and HTTP requests. Visual layout, the speech features and keyboard flow were not exercised in a real browser.

## Behaviour changes to know about

- Old, untouched rows are now deleted after 180 days. Set `RETENTION_DAYS=0` to keep everything.
- The morning brief will not send twice in one day unless called with `?force=1`.
- A browser request from another origin that tries to change data gets 403.
