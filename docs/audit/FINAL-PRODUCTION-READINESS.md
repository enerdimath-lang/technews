# Final production readiness: sign-off

Date: 28 Dec 2026. Branch: `feat/unified-command-center`. Target: Vercel + Neon PostgreSQL.

**Verdict: ready to deploy.** No critical issue was found. Six safe improvements were made. Five notes remain; none blocks launch.

This pass covers everything added since `20-POINT-PRODUCTION-AUDIT.md`: the three curriculum tracks and their notes, the project walkthroughs, the target-company directory, the experience rule, the new pitch wording, the lookup links and the mentor quiz. The earlier audit's fixes were re-checked, not redone.

## How it was checked

| Check | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm run lint` | 0 errors, 0 warnings |
| `npm test` | 69 of 69 pass |
| `npm run finder:test` | 47 pass, 2 skipped, 0 fail |
| `npm run build` | compiles |
| `npm run test:smoke` against the production build | 51 of 51 pass |
| Browser sweep (Edge, 375 px wide), 22 screens in each of the 3 themes | 66 of 66 with no sideways scroll, no console error, no unnamed control |
| Keyboard: Tab through curriculum, target companies and walkthroughs in 3 themes | every stop shows a focus ring; Enter opens a card |
| Requests against the running build (cookie flags, cross-site writes, body size, headers, fallbacks) | all as expected, listed below |

## The 20 points

| # | Area | Result | Evidence |
|---|---|---|---|
| 1 | Access control | PASS | All 34 API routes use `privateRoute` or check their own secret (scripted scan). Every page calls `requirePageSession`; the proxy checks again. |
| 2 | Session cookie | PASS | Read from a real sign-in: `HttpOnly`, `Secure` (on HTTPS), `SameSite=Lax`, `Path=/`, 30 days, HMAC-signed. Wrong password returns 401; attempts are throttled in the database. |
| 3 | CSRF / Origin | PASS | With a valid cookie, a cross-site `POST`, `PUT`, `PATCH` and `DELETE` each return 403, by `Sec-Fetch-Site` and by `Origin`. Checked on old and new routes. |
| 4 | Input validation | PASS | Every write parses a Zod schema with length limits. New routes accept only known ids: an unknown curriculum item, project module or study module returns 400. A 600 KB body returns 413. |
| 5 | SSRF | PASS | Link previews connect through a DNS lookup that refuses private addresses, re-check every redirect and cap the read at 512 KB. The new lookup links are built in the browser from a parsed hostname; the server fetches nothing for them. |
| 6 | Secrets and PII | PASS | The values of all configured secrets were searched for in the client bundle and in all 384 tracked files: 0 hits. `.env` is not tracked. Logs pass through `redact`. The mentor log records the mode and focus, never what was said. |
| 7 | XSS | PASS | One `dangerouslySetInnerHTML`, for the fixed theme script. All new text is rendered by React. Every `target="_blank"` link has `rel="noopener"`. |
| 8 | Indexes | FIXED | Added `Opportunity(source, status)`, `StudySession(moduleId, day)`, `StudySession(learningItemId)` (foreign key) and `LinkedInConnection(opportunityId)`. Migration `20261229090000_filter_indexes`. |
| 9 | N+1 and unbounded queries | FIXED | The curriculum page loaded every study session ever logged; it now sums in the database and looks back 400 days. The step that moves over-experienced listings down is capped at 1,000 rows. Page queries run in `Promise.all`. |
| 10 | Outbound timeouts | PASS | Feeds and APIs: 20 s with one retry. Link previews: 8 s. AI: 35 s, 2 retries. Job Finder: per-call timeout. Database: 10 s connect, 30 s query. RSS is parsed from text already fetched, never by the parser's own request. |
| 11 | Health checks | PASS | `/api/health` 200 with `no-store`; `/api/readyz` 200 when the database answers and 503 without saying why. |
| 12 | Request ids | PASS | Every response carries `X-Request-Id`. A well-formed id from the caller is kept; a malformed one is replaced. |
| 13 | Cron locking | PASS | Runs are claimed under a PostgreSQL advisory lock; a stale run is marked failed. Cron routes return 401 without, or with a wrong, `CRON_SECRET`. |
| 14 | Missing or slow services | PASS | With no `LLM_API_KEY`: mentor, pitches, notes and scoring answer from templates and rules. With no `TELEGRAM_BOT_TOKEN`: the morning brief dry run returns 200 with `telegram: skipped`. Each feed fails alone. |
| 15 | Client bundle | FIXED | The whole curriculum and its notes were shipped to the browser because a client component imported two constants from that file. The constants moved to `pace.ts`: client JavaScript fell from 914 KB to 779 KB. The project walkthrough text stays on the server. |
| 16 | Cold start | FIXED | The target-company seed ran an insert of 60 rows on every cold start. It now counts first and writes only when a company is missing. Seeding three times added 60, 0, 0. |
| 17 | Security headers | PASS | `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Content-Security-Policy`, `Strict-Transport-Security`, `Permissions-Policy` and `X-Robots-Tag` are set; `X-Powered-By` is absent. |
| 18 | Mobile layout | FIXED | A long unbroken name made the SEO walkthrough page 16 px too wide at 375 px; long names now wrap. Earlier in this work, a long code line and a long "Up next" title were fixed the same way. |
| 19 | Keyboard and names | PASS | All cards are native `details`/`summary`, checkboxes sit inside labels, icon-only buttons have `aria-label`. |
| 20 | Smoke test coverage | FIXED | `scripts/smoke.mts` now loads the 13 new screens, checks that each shows its key content, and checks that the new write routes refuse an unknown id. It still writes nothing, so it is safe against production. |

## Notes that do not block launch

1. **Not yet deployed.** Everything above ran against a local production build and a local PostgreSQL. Vercel and Neon themselves were not exercised. Run the smoke test against the live address after the first deploy (step 5 below).
2. **AI paths were not exercised.** No `LLM_API_KEY` was set on this machine, so AI-written pitches, notes, scores and mentor replies were not run. Their fallbacks were. After adding a key, draft one pitch and run one mentor quiz before relying on them.
3. **Speech was not tested with a microphone.** The pages render and the text path works; listening and speaking need a real browser session with microphone permission.
4. **Dependency advisories.** `npm audit` reports 4 high-severity issues, all inside the Prisma command-line tool's own dependencies (`effect`, `mysql2`). The running app uses PostgreSQL through `@prisma/adapter-pg` and does not load them. The fix is Prisma 8, a breaking upgrade.
5. **Content is unreviewed.** The curriculum notes, interview answers, project walkthroughs and the 60 target companies were written in this work and checked for shape, links and length, not for technical accuracy by a second person. The walkthroughs come from each project's README and code comments, not a line-by-line audit.

Also still true from the earlier audit: the Content Security Policy has no `script-src` restriction, and the sign-in throttle trusts `X-Forwarded-For`, which is correct on Vercel.

The Job Finder (`services/job-finder`) is a separate long-running program and does not run on Vercel. Its tab loads and its queue shows as unavailable; everything else works.

## 5-minute deployment checklist: Vercel + Neon

**1. Neon (1 minute).** Create a project. Copy two connection strings:
- pooled (the host contains `-pooler`) for `DATABASE_URL`
- direct (pooling off) for `DIRECT_URL`

**2. Secrets (1 minute).** Generate three values, one per variable:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**3. Vercel environment variables (2 minutes).** Import the GitHub repository, then add:

| Variable | Required | Value |
|---|---|---|
| `DATABASE_URL` | yes, unless you use `DB_HOST` | Neon pooled string |
| `DIRECT_URL` | yes, unless you use `DB_HOST` | Neon direct string (migrations use it) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | alternative to the two above | The database as separate settings. The password is used as typed, with no encoding. On a pooler in transaction mode also set `DB_MIGRATE_PORT` to the session port. |
| `ADMIN_PASSWORD` | yes | your sign-in password; make it long |
| `SESSION_SECRET` | yes | generated value |
| `CRON_SECRET` | yes | generated value; Vercel Cron sends it for you |
| `LLM_API_KEY` | recommended | turns on AI summaries, scoring, pitches and the mentor |
| `LLM_BASE_URL`, `LLM_MODEL` | optional | any OpenAI-compatible endpoint; default model `gpt-4o-mini` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | optional | morning brief to Telegram |
| `TELEGRAM_BOT_SECRET`, `TELEGRAM_ALLOWED_CHAT_ID`, `INGEST_TOKEN` | optional | phone capture |
| `APP_URL`, `BRIEF_WEBHOOK_URL`, `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `RETENTION_DAYS`, `LOG_LEVEL` | optional | see `.env.example` |

Leave the build command alone: Vercel runs `vercel-build`, which is `prisma generate && prisma migrate deploy && next build`.

**4. Deploy.** The build applies all 7 migrations to Neon. To run them by hand instead, from your machine with the two Neon strings in `.env`:

```bash
npm run db:migrate   # prisma migrate deploy
npm run db:seed      # optional: roadmap steps, samples and the 60 target companies
```

Seeding is optional because the first page load does the same thing, and running it twice adds nothing.

**5. Verify (1 minute).**

```bash
SMOKE_URL=https://your-app.vercel.app npm run test:smoke
```

With `SESSION_SECRET` and `ADMIN_PASSWORD` in your local `.env` set to the production values, the signed-in checks run too. Then sign in, press **Refresh now** on the Tech Radar, and confirm in Vercel that the two cron jobs (02:00 and 02:30 UTC) are listed.

## Rollback

Every migration in this work only adds tables, columns or indexes, so the previous deployment keeps working against the new database. To roll back, promote the previous deployment in Vercel; no database change is needed.
