# Job Aggregator — Change Log

Running log of upgrades. Most recent session at the top.

---

## Career OS: four calm tabs, three-track learning, hand-sent outreach (2026-12-23)

The everyday app is now `/os/` and `/` redirects to it. Four tabs: Today, Jobs,
Companies & Outreach, Daily Learning. Everything else is under "More".

- **Today**: three lesson chips with time left, Emails x/15, LinkedIn x/20, Jobs x/5,
  the five follow-up nudges, replies, and application follow-ups. `GET /api/outbound/today`.
- **Jobs**: `GET /api/jobs/top` gives the best open matches, full-time and India-reachable
  first. New profile `fde-ai` (Forward Deployed, AI Implementation, Solutions and
  Implementation Engineer) next to the email and backend ones. Four buttons per card.
- **Companies & Outreach**: Y Combinator directory added to discovery (team size and
  country known). Each company gets a DNS + homepage SEO audit, a country, and contacts
  from its own about/team/contact pages, or from Hunter / Apollo when a key is set.
  Open in Gmail, Copy pitch, Connect on LinkedIn, Mark sent. A hand-sent email is logged
  with `outreach_logs.manual`; the scheduler never follows it up, and it returns as a
  nudge after 3 days.
- **Daily Learning**: tracks are now FDE & Backend/AI, Technical SEO & Marketing, and
  Email Infra, KumoMTA & CRM. Every lesson has five notes, a quiz question, a study
  timer (60 or 25 minutes), and a read-aloud button. Content is in
  `src/outbound/seed/tracks/`. Video links are YouTube searches, so they cannot go dead.
- **Database**: `src/db/migrations/004_career_os.sql`, additive only. The old
  CRM_Data_Pipelines lessons stay in the table and show only if they hold notes or a
  completion.
- **Removed**: `today.html` (merged into the Today tab), the Command center view, the
  per-page copies of the navigation bar (now `src/public/js/nav.js`), and the
  `_diag_*.js` scratch files. `index.html` is now `jobs.html`.
- **Fixed**: the email scheduler picked between equally due contacts in no fixed order.
- **Not done**: Product Hunt. Its feed gives no company website and it refuses automated
  requests for the link, so it is not a discovery source.

---

## Session 13 — Backend profile, unconfirmed emails, fewer sources

- **Second job profile, "Backend & Automation"** (`src/config/profiles/backend-automation.js`):
  own title families, skills and weights. Every job is scored by both profiles and
  keeps the better score. Filter by profile on Jobs and the Daily Apply Queue, or
  with `?profile=`. LinkedIn and Jobicy also search for these roles.
  `ACTIVE_PROFILE` limits the app to one profile. Automatic form filling and
  auto-apply still follow the email profile only.
- **Unconfirmed emails** can be settled on the Email scheduler screen: "Mark as
  Sent" lets follow-ups continue, "Send Again" puts the email back in the queue.
- **Naukri, Indeed, Unstop, Startup.jobs and The Muse are no longer fetched.** They
  refuse automated access. Their adapters are still in `src/services`.
- Accented titles such as "Sênior" count as senior.

---

## Session 12 — Replies, daily summary, exports, backups, insights

- **Reply detection** (`IMAP_*`). Reads the inbox every 5 minutes, read-only. A
  reply stops follow-ups to the company, "no" also blocks the contact, a bounce
  counts towards the 3% limit, an out-of-office changes nothing. Follow-ups wait
  while the inbox cannot be read. Only messages from people we emailed are opened.
- **Today page**, also by email with `DIGEST_EMAIL_TO`: new matches, follow-ups
  due, replies. The email goes only to you and is not outreach.
- **Tailored resume as PDF or Word**, listed on the Profile page. Built from the
  uploaded resume; it reorders and never adds a claim.
- **Daily backups** in `data/backups` (`BACKUP_DIR`), newest 14 kept, checked
  after writing and always made before old listings are deleted.
  `npm run db:backup`, `npm run db:restore -- <file> <new_database>`.
- **Insights page**: weekly charts, health of each job source, backups.
- Follow-up dates no longer need `db:migrate:applications`. New tables and the
  status history trigger are created at start.
- RemoteOK is back on.

---

## Session 11 — Audit and production hardening

Database: no migration to run. The status list in `schema.sql` got wider.

- **Data loss fixed.** The hourly purge deleted saved, interview, offer and
  rejected applications with their listing. It now removes only listings no source
  has returned for 30 days, and never a tracked application.
- **Tracking fixed.** "Mark as Applied" on the queue works. Editing notes keeps the
  stage and applied date. Dates no longer shift by a day. The same job shows the
  same score on every page. The app starts after `recruiter-replied` is used.
- **Access.** Listens on this computer only (`HOST`); `APP_PASSWORD` adds a login
  and is required for network access. Other websites cannot call the API.
- **Auto-apply is off by default** (`AUTO_APPLY_ENABLED`). It no longer types a
  made-up summary or experience, no longer hides filtered jobs, and counts an
  application only when the site confirms it.
- **Matching.** Whole-word seniority filters ("Internal" is not "intern"), one
  parser for years of experience.
- **Sources.** Hacker News read a thread from 2020; it now reads the latest one.
  Each source is saved as it finishes. Unchanged ATS boards stay fresh. Tracked
  companies work on all 9 ATSes.
- **New.** Excel export of the current filters, list of sources that returned
  nothing, database check in `/health`, clean shutdown.
- **Tests.** `tests/core.test.js`, `tests/app.db.test.js`. Removed the unused
  `better-sqlite3` package and updated vulnerable ones.

---

## Session 10 — Outbound OS

New module at `/os/`: `src/outbound/` (TypeScript), `web/` (React), migration
`003_outbound_os.sql`. Existing files changed: `src/index.js` (mounts the module,
JSON limit 5 MB), one nav link in each `src/public/*.html`, `package.json`,
`.env.example`, `.gitignore`, `README.md`. No existing table, route or job changed. See the README.

---

## Session 9 — Personal AI Job Finder for Email Infrastructure

Repositions the app from a generic aggregator into a **personal job finder
that surfaces 5–15 high-quality email-infrastructure roles a day** instead of
hundreds of low-relevance ones. No crawler, DB schema, ATS adapter, or auto-
apply logic changed — this is a config + scoring + routing + UI layer on top.

### 1. Role families — the discovery allow-list — `src/config/roleFamilies.js` (NEW)

The 18 target role families are now a first-class, single-source config:

```
Email Infrastructure Engineer · Email Deliverability Engineer ·
Deliverability Specialist · SMTP Engineer · Email Platform Engineer ·
Email Systems Engineer · Messaging Engineer · Email Operations Engineer ·
Email Reliability Engineer · KumoMTA Engineer · PowerMTA Engineer ·
AWS SES Engineer · Marketing Automation Engineer ·
Marketing Automation Specialist · CRM Engineer ·
Backend Engineer (Messaging) · Backend Engineer (Email Systems) ·
Technical Email Specialist
```

Each family carries title regexes and a `weight` (1.0 core → 0.8 adjacent).
The two ambiguous `Backend Engineer (…)` families require a **context** hit in
the description (Kafka/pub-sub/notification for Messaging; SMTP/MTA/DKIM for
Email Systems) so "Backend Engineer" doesn't swallow the whole feed.

Unrelated roles are **ignored by default**. `EXTENDED_ROLE_FAMILIES` (generic
Backend/DevOps/SRE/…) only match when the caller opts in via `?allRoles=1` or
`ENABLE_EXTENDED_ROLES=1`. `targetTitles` in the profile is now *derived* from
this file so scope and scoring can never drift apart.

### 2. Company directory — 28 → 240+ — `data/companies-directory.json` (NEW)

`src/config/companies.js` keeps only the hand-verified base rows; the bulk of
the directory lives in a JSON file merged in through the same `build()`
normaliser. **242 curated companies** across 12 categories, each with
category · priority (High/Medium/Low) · verified · remoteFriendly · ats ·
careers · country. Two new categories: **Email Infrastructure** (MTA vendors,
mail hosting) and **Deliverability Tools** (DMARC, seed testing, warm-up).

Obeys the project's "never guess a slug" rule: directory rows ship with no ATS
slug (`verified:false`, `disabled:true`) until `company:verify` /
`discoverCompany` promotes them — so the poller never hammers 404s.

New helpers: `getCompanyDirectory()` (undeduped metadata view — fixes shared-
board companies like Twilio/SendGrid/Segment losing their priority to a slug
dedup), `getCompanyByName()`, `getCompanyPriority()`, `getCompanyStats()`.
`getAllCompanies()` (the slug-deduped **poll** list) is unchanged in meaning.
Both merged lists are now memoised against the overlay mtime — cheap even at
1000 companies scored per request.

### 3. Six-signal ranking — `src/utils/matcher.js`, profile weights

The match score now blends six signals (weights sum to 100):

| Signal | Weight | What it measures |
|---|---|---|
| Role | 30 | title lands in a target family × family weight |
| Skill (deliverability + infra) | 25 + 10 | how many of your skills the JD asks for |
| Company Priority | 12 | High / Medium / Low / untracked |
| Experience | 8 | stated band fits your 2-yr target |
| Remote | 8 | remote posting (when `preferRemote`) |
| Location | 7 | posting in `preferredLocations` |

A **skill-saturation** factor (deliverability 0.4, infra 0.5) fixes the long-
standing score-compression bug: covering ~40 % of the weighted deliverability
skills now earns full skill marks, so a genuine KumoMTA/SMTP role scores 75–99
instead of getting buried in the teens. Category adjustment still applies after
the weighted sum, clamped to 0–100. `breakdown.title` is kept as an alias of
`breakdown.role` so intelligence.js and the dashboard need no changes.

### 4. Badges — `src/config/badges.js` (NEW)

```
90–100  Apply Now       (green, filled)
80–89   High Priority   (blue)
70–79   Good Match      (amber)
< 70    Below Threshold (hidden by default)
```

Every job in the API response carries `match_badge` / `match_badge_id`.

### 5. 70 % default, role gate on — `src/routes/jobs.js`

- Default `minScore` is now **`profile.minMatchScore` = 70** (was 0). Sub-70
  jobs are hidden unless you pass `?minScore=0`. The three badged tiers (70 /
  80 / 90) are the dropdown options.
- The role gate (`filterJobs`) is **on by default** — the app ignores roles
  outside the 18 families. `?allRoles=1` (or `relevantOnly=0`) opens it up.
- The scoring pipeline was extracted into `buildScoredJobs()` and shared with
  the queue endpoint.

### 6. Daily Apply Queue — `GET /api/jobs/daily-queue` + `queue.html`

The day's short-list: the **top 10–20 still-unapplied** in-scope jobs by score
(bounds from `profile.dailyQueue`), never below threshold, over a 7-day window
so it's rarely empty. New page `/queue.html` renders ranked cards with badge ·
role family · company priority · one-line summary · matched skills · Open &
Apply / Applied / Save / Ignore. Response includes a `byBadge` rollup.

### 7. Dashboard — `src/public/*`

- New **Badge** and **Role Family** columns; company-priority tag next to the
  company name; min-score dropdown defaults to "≥ 70"; "Relevant roles only"
  toggle replaced by "Include all roles" (gate is on by default).
- Score-breakdown panel now shows all six bars (Role · Skill · Company
  Priority · Experience · Remote · Location) with corrected maxes.
- Nav gains **Daily Apply Queue**; new `GET /api/companies/stats` powers a
  directory rollup.

### Files this session

```
src/config/roleFamilies.js         NEW — 18 families + patterns + context gates
src/config/badges.js               NEW — Apply Now / High Priority / Good Match
data/companies-directory.json      NEW — 240+ curated companies
src/config/companies.js            directory merge + registry + stats helpers
src/config/profiles/email-infrastructure.js  six-signal weights, saturation,
                                              minMatchScore 70, dailyQueue
src/utils/matcher.js               role-family + priority + remote + saturation
src/utils/filter.js                role gate reads roleFamilies (title+context)
src/config/intelligence.js         new High-value categories; breakdown fields
src/services/intelligence.js       scoreBreakdown adds companyPriority + remote
src/routes/jobs.js                 70 default, role gate on, buildScoredJobs,
                                   GET /api/jobs/daily-queue
src/routes/companies.js            GET /api/companies/stats
src/index.js                       API info: daily-queue + companies/stats
src/public/index.html              badge/role columns, 70 default, all-roles
src/public/js/jobs.js              badges, role family, shared reloadView hook
src/public/js/api.js               getDailyQueue / getCompanyStats
src/public/js/queue.js             NEW — queue renderer
src/public/queue.html              NEW — Daily Apply Queue page
src/public/css/style.css           badge / priority / role-fam / queue-card
README.md · CHANGES.md             this entry
```

### How to use

```bash
# The default feed is now role-gated + 70 %+ — your short daily list:
curl "http://localhost:3000/api/jobs"

# The day's apply queue (top 10–20, unapplied, in-scope):
curl "http://localhost:3000/api/jobs/daily-queue?limit=15"

# Widen deliberately when you want to browse everything:
curl "http://localhost:3000/api/jobs?minScore=0&allRoles=1"

# Directory rollup:
curl "http://localhost:3000/api/companies/stats"
```

Smoke-tested end-to-end: an "Email Deliverability Engineer @ Twilio (SendGrid)"
posting scores 99 → **Apply Now**, appears in both the role-gated feed and the
Daily Apply Queue; the 280 pre-pivot generic rows (data-entry, mobile dev, exec
assistant) are all correctly filtered out of the default view.

---

## Session 8 — Phase 10: Job Intelligence + Phase 11: Resume Tailoring

Two additive layers on top of the existing matcher — neither changes the
matcher, filter, DB schema (beyond a new `resume_versions` table), or
auto-apply logic.

### Phase 10 — Job Intelligence Engine

`src/services/intelligence.js` is a pure transformer over the matcher's
output. It never re-scores; it explains.

For every job the engine returns:

```
{
  recommendation:  Apply Immediately | Strong Match | Good Match |
                   Consider Applying | Low Priority | Skip
  readiness:       Ready | Mostly Ready | Needs Preparation | Not Suitable
  matchedSkills, missingSkills, criticalMissing
  requiredTechnologies      // Terraform, Ansible, K8s, GraphQL, …
  studyTopics               // config-mapped from missing skills
  scoreBreakdown            // title / skill / experience / infrastructure /
                            // company / location + total (0..100)
  summary                   // one templated sentence, no AI
  companyInfo               // category / ats / priority / verified /
                            // remoteFriendly / highlight
}
```

All decisions (thresholds, category boosts, templates, study-topic
mappings, required-tech detectors, cache key fields) live in
`src/config/intelligence.js`. Change a rule there — no code change.

Small LRU cache (500 entries) keyed on job title + description + company
+ match score, so paginating / re-serving jobs doesn't re-compute.

Wiring:
- `src/routes/jobs.js` — every job in the API response now carries
  `intelligence`. New query params `?recommendation=...` and
  `?readiness=...` filter server-side.
- Dashboard — two new filter dropdowns, a "Recommendation" column,
  ★ for high-priority companies, and a per-row expander that shows the
  full panel: recommendation badge · summary · score breakdown bars ·
  company info · matched skills · missing skills · required tech ·
  study topics · **Generate Tailored Resume** button.

Smoke test:
- Strong deliverability role at Twilio → **Strong Match / Ready**.
- Ruby-on-Rails role at random SaaS → **Skip / Needs Preparation**.

### Phase 11 — Resume Tailoring Engine

`src/services/resumeTailor.js` returns a structured tailored resume for a
given job. **Hard rules, enforced by construction:**

1. Never invents skills, projects, companies, certifications, or dates.
2. Only fields present in the master resume appear in the output.
3. Reorders / emphasises are derived from the job's matched keywords —
   no interpretation.
4. The master resume (`user_profile` + `data/resume/`) is read-only.

Output includes: header · summary · skills (`emphasised` / `other` /
`missingFromJob`) · experience (reordered, bullets ranked by keyword
hit) · projects (same) · education (pass-through) · ATS coverage
(`covered` / `missing` / `score`) · non-binding suggestions ·
`integrity: { source: 'master-resume', invented: false, generatedAt }`.

Renderers: `renderText(tr)` and `renderHtml(tr)` produce
plain-text and standalone HTML files. PDF / DOCX exports return
501 for now — adding those needs `pdfkit` / `docx` packages installed;
the route was structured so plugging them in is a one-file addition.

Storage — new table `resume_versions`:

```sql
resume_versions (
  id, label, job_id → jobs, target_company, target_role,
  notes, content JSONB, ats_score, keyword_coverage,
  created_at, updated_at
)
```

Schema is additive & idempotent (existing rows untouched). DB helpers:
`createResumeVersion / listResumeVersions / getResumeVersion /
updateResumeVersion / deleteResumeVersion`.

API — new `src/routes/resume.js`, mounted at `/api/resume`:

| Endpoint | Purpose |
|---|---|
| `POST /api/resume/tailor` | Preview a tailored resume for a job — nothing saved |
| `POST /api/resume/versions` | Tailor + persist a version (auto-labels v1/v2/…) |
| `GET /api/resume/versions[?jobId=]` | List (newest first) |
| `GET /api/resume/versions/:id` | Full stored content |
| `PATCH /api/resume/versions/:id` | Update label / notes only. `content` is immutable — re-tailor to regenerate |
| `DELETE /api/resume/versions/:id` | Delete |
| `GET /api/resume/versions/:id/download?format=html|txt` | Download |

UI — every job row's intelligence panel has a **Generate Tailored
Resume** button. It runs a preview, shows ATS coverage +
emphasised skills + missing gaps + suggestions in a confirm dialog,
saves on OK, and offers to open the HTML output.

Smoke test:
- Given a master resume with SMTP / KumoMTA / DKIM / DMARC / SPF /
  Node.js / Python and a job that asks for those, the tailor:
  emphasises exactly those skills, keeps AWS SES / Postgres / etc. in
  the "other" bucket (JD didn't mention them), surfaces PowerMTA / BIMI
  / DNS as `missingFromJob` (not added to emphasised), reorders the
  email-infra role above the backend role, and stamps
  `integrity.invented: false`.

### Files this session

```
src/config/intelligence.js         NEW — recommendation + readiness rules, templates
src/services/intelligence.js       NEW — engine (LRU-cached)
src/services/resumeTailor.js       NEW — tailor + renderText/renderHtml
src/routes/resume.js               NEW — /api/resume/*
src/routes/jobs.js                 attaches intelligence + rec/readiness filters
src/index.js                       mounts /api/resume
src/db/schema.sql                  resume_versions table
src/db/index.js                    resume-version CRUD helpers
src/public/index.html              recommendation + readiness filter dropdowns
src/public/js/jobs.js              new Recommendation column, expander, tailor btn
src/public/js/api.js               tailorResumePreview / saveResumeVersion / …
src/public/css/style.css           rec-badge / intel-panel / chip / bar styles
README.md                          mentions
CHANGES.md                         this entry
```

### How to use

```bash
# Filter by recommendation from the dashboard (or via API):
curl "http://localhost:3000/api/jobs?recommendation=Strong%20Match&readiness=Ready"

# Tailor a resume for a job (preview only, nothing saved):
curl -X POST http://localhost:3000/api/resume/tailor -H 'Content-Type: application/json' -d '{"jobId":123}'

# Save the tailored version:
curl -X POST http://localhost:3000/api/resume/versions -H 'Content-Type: application/json' -d '{"jobId":123,"notes":"round 1"}'

# List all versions for a job:
curl "http://localhost:3000/api/resume/versions?jobId=123"

# Download version #7 as HTML:
open http://localhost:3000/api/resume/versions/7/download?format=html
```

Every action goes through the dashboard too — click the ▸ button on a
row to expand the intelligence panel, then **Generate Tailored Resume**.

---

## Session 7 — Phase 5.5: Company Management CLI

`scripts/company.js` is a new CLI that automates the previously manual
"discover → verify → copy-paste into companies.js" workflow. It reuses the
existing `autoDetect.js`, `validateCareersUrl`, `verify-companies.js` and
category detector. It NEVER edits `src/config/companies.js`.

### Storage model — overlay layer

The base config in `src/config/companies.js` is read-only from the CLI. All
mutations land in `data/companies-overlay.json`:

```json
{
  "companies": [ ...Company ],
  "deleted":   [ "Base Name To Shadow", ... ],
  "meta":      { "updatedAt": "..." }
}
```

`getAllCompanies()` was extended (in `src/config/companies.js`) to merge
base + overlay with these rules:
  - Entries whose name appears in `deleted[]` are dropped from base.
  - Entries whose name matches an overlay entry are overridden by the
    overlay entry (so `company:disable` works on base rows).
  - Overlay entries are appended.
  - mtime-cached so per-request `getAllCompanies()` is still cheap.

### Commands

| npm script | Behaviour |
|---|---|
| `company:add "Name"` | `autoDetect` + `validateCareersUrl` + category-detect + dedup, then append |
| `company:verify "Name"` | Probe declared ATS + careers URL; write updated `verified` / `disabled` |
| `company:update "Name"` | Re-run discovery; refresh ats/slug/careers only. Custom fields preserved |
| `company:disable "Name"` / `company:enable "Name"` | Toggle only `disabled` — nothing else changes |
| `company:remove "Name" [--force]` | Confirm-then-remove. Overlay entry: dropped. Base entry: tombstoned in `deleted[]` |
| `company:list [--verified] [--disabled] [--category=key] [--priority=High]` | Pretty-print with origin column |
| `company:export [--format=json|csv] [--verified] [--category=x] [--priority=y] [--out=file]` | Write to stdout or `--out` |
| `company:import <file>.csv|.json [--dry-run]` | Bulk-add with validate → dedup → autoDetect fallback → categorise → summary report |

Also invokable directly as `node scripts/company.js <cmd>` for the same
behaviour (npm scripts are convenience aliases).

### Safety guarantees

- **Never overwrites automatically.** `add` refuses when the candidate
  matches by name / website / careers / (ats,slug) — surfaces a warning
  instead. `import` skips duplicates with a per-source count.
- **Never guesses a slug.** ATS + slug only land in the overlay when
  `autoDetect(name)` confirmed live jobs against the ATS. If discovery
  fails, the entry is inserted as `disabled: true`, `verified: false` — a
  visible placeholder rather than a silent bad row.
- **Never edits `src/config/companies.js`.** All mutations are in
  `data/companies-overlay.json`. Reverting the CLI's changes is a single
  `rm` of that file.
- **Preserves custom metadata on update.** Only discovery-driven fields
  (`ats`, `slug`, `careers`, `verified`, `disabled`) are touched by
  `update`. Notes, tier, priority, country stay intact.

### Category detection

`scripts/lib/categoryDetector.js` uses keyword rules ordered
highest-confidence → lowest. Recognised keys:

```
esp, marketingAutomation, coldEmail, crm, emailSecurity,
cloudMessaging, customerEngagement, ecommerce, saas, emailValidation
```

Rules never fire on ambiguity — if no rule matches, the entry is inserted
with `category: ''` (rendered as "uncategorized" in the CLI output).

### Files this session

```
data/companies-overlay.json          NEW (created on first CLI write)
scripts/company.js                    NEW — CLI dispatcher
scripts/lib/companyStore.js           NEW — overlay CRUD + merge helpers
scripts/lib/categoryDetector.js       NEW — keyword-rule category detector
src/config/companies.js               overlay-aware getAllCompanies()
package.json                          npm scripts: company / company:add / …
README.md                             CLI mention
CHANGES.md                            this entry
```

### How to use

```bash
# Add — discover + verify + append (never edits companies.js)
npm run company:add "Mailgun"

# Verify — probe declared ATS, cross-check careers URL
npm run company:verify "Mailgun"

# Bulk import — CSV or JSON
npm run company:import ./import/vendors.csv

# List — origin column tells you if the entry is base or overlay
npm run company:list --verified --priority=High

# Export — stdout or --out=file
npm run company:export --format=csv --category=esp --out=verified-esp.csv

# Disable / re-enable (no other fields change)
npm run company:disable "Mailgun"
npm run company:enable  "Mailgun"

# Remove — confirms, then drops overlay row or tombstones base row
npm run company:remove "Mailgun"        # asks Y/N
npm run company:remove "Mailgun" -- --force
```

Reverting all CLI changes: `rm data/companies-overlay.json`.

---

## Session 6 — Phases 6–9: Multi-ATS framework, resume parser, tracking

### Phase 6 — Multi-ATS collection framework

`src/services/ats/` is a new package with one adapter per ATS and a single
runner. Every adapter implements the same contract:

```js
module.exports = { key, displayName, fetch(company) => { jobs, notModified } }
```

Adapters shipped:
  - **greenhouse** — `boards-api.greenhouse.io`
  - **lever** — `api.lever.co/v0/postings`
  - **ashby** — `api.ashbyhq.com/posting-api/job-board`
  - **workable** — `apply.workable.com/api/v3/accounts`
  - **smartrecruiters** — `api.smartrecruiters.com/v1/companies`
  - **teamtailor** — `<slug>.teamtailor.com/jobs.json`
  - **bamboohr** — `<slug>.bamboohr.com/jobs/embed2.php?json=1`
  - **personio** — `<slug>.jobs.personio.com/xml` (XML parsed via xml2js)
  - **workday** — paginated POST at `<host>/wday/cxs/<tenant>/<siteId>/jobs`
    (needs `host`/`tenant`/`siteId` on the company row — Workday tenants are
    per-customer and can't be discovered from a slug alone)

`src/services/ats/index.js` exposes `runAllAts(companies, opts)`:
  - p-limit concurrency (default 4), retry/backoff via existing `httpClient`.
  - Isolates per-adapter failures — one bad ATS doesn't stop the batch.
  - Normalises every job into the row shape `db.upsertJobs` expects.
  - Drops jobs below `minSkillScore` (default 25) before returning.
  - Deduplicates by `external_id` first, `apply_link` second.
  - Structured summary log: `companies / notModified / skippedLowSkill /
    fetched / failed / dedup / jobs / ms`.

`src/services/companyPortals.js` is now a thin wrapper that combines the
static config with CSV-imported tracked companies and delegates to the
runner. All ETag / normalisation / stripHtml logic moved to
`src/services/ats/_base.js`.

### Phase 7 — Resume parser

`src/services/resumeParser.js` extracts a profile candidate from a PDF or
DOCX resume. Deps added to `package.json` (`pdf-parse`, `mammoth`) — the
module throws `MISSING_DEP` with an install hint if they aren't present.

Extraction is heuristic (regex + skill dictionary derived from
`profile.skills.deliverability + .infrastructure`). Returns:

```js
{ name, email, phone, yearsOfExperience, skills, titles, locations, summary, rawText }
```

New route: **`POST /api/profile/parse-resume`**
  - Accepts a multipart `resume` file, or falls back to the resume already
    on disk (`user_profile.resume_path`).
  - Returns `{ parsed, diff }` — the diff shows what would change if the
    user accepts. **Never mutates the profile by default.**
  - `?apply=true` performs an ADDITIVE merge only: fills blank scalars, adds
    new skills. Existing non-empty fields are preserved so a bad parse
    can't clobber good data.

### Phase 8 — Dashboard filters + Save/Ignore

New dashboard filters on `index.html`:
  - **ATS** (Greenhouse / Lever / Ashby / …) — resolved via
    `companies.js` at query time
  - **Company Category** (all 10 buckets)
  - **Verified companies only** (checkbox)
  - **Remote only**
  - **Hours** widened to 24h / 48h / 7d / 30d
  - **Sort** — Match ↓ / Posted ↓ / Company A→Z
  - Match filter defaults to 50, with an 80 (auto-apply) option

New job-row actions:
  - **Save** — bookmarks the job (`status=saved`), still visible in
    "Unapplied" or "Saved" status filter
  - **Applied** — manual applied (existing)
  - **Ignore** — hides from feed (`status=ignored`)
  - **Auto-Fill** — existing (still category+score gated)

Server-side changes (`src/routes/jobs.js`):
  - New query params: `ats`, `category`, `verifiedOnly`, `remote`, `sort`
  - `sort=match|company|date` — controls the final in-memory sort
  - Filters `ats` / `category` / `verifiedOnly` are applied against the
    companies-config lookup pre-scoring so pagination counters are
    accurate.

### Phase 9 — Application tracking

Widened status enum with the 11 lifecycle values:

```
saved, applied, auto-filled, submitted,
hr-screening, technical-interview, manager-interview, final-interview,
offer, rejected, withdrawn
```

Legacy statuses (`new / pending / applying / failed / skipped / ignored /
interview`) remain valid for backward compatibility — existing rows are
untouched.

Schema updates (`src/db/schema.sql`) — all idempotent:
  - `applications.notes TEXT DEFAULT ''`
  - `applications.resume_version TEXT DEFAULT ''`
  - `CHECK` constraint on `status` widened; `DO $$ … $$` block
    drop-and-recreates the constraint on existing installs
  - `updateApplication()` now accepts `notes`, `resume_version`; `applied_at`
    stamped on both `applied` and `submitted`

New API endpoints:
  - `POST /api/applications/:jobId/save`   — bookmark (status=saved)
  - `POST /api/applications/:jobId/ignore` — hide (status=ignored)
  - `PATCH /api/applications/:jobId`       — update status / notes /
    resume_version in one call. Idempotent: creates the row if none exists.

Duplicate prevention: `applications.job_id` already carries a `UNIQUE`
constraint, so double-clicking Apply / Save / Ignore never creates a
duplicate row — it upserts.

### Files this session

```
src/services/ats/_base.js           NEW — shared ETag cache, stripHtml
src/services/ats/greenhouse.js      NEW
src/services/ats/lever.js           NEW
src/services/ats/ashby.js           NEW
src/services/ats/workable.js        NEW
src/services/ats/smartrecruiters.js NEW
src/services/ats/teamtailor.js      NEW
src/services/ats/bamboohr.js        NEW
src/services/ats/personio.js        NEW
src/services/ats/workday.js         NEW
src/services/ats/index.js           NEW — registry + runner
src/services/companyPortals.js      thin wrapper over runner
src/services/resumeParser.js        NEW — pdf/docx → candidate profile
src/db/schema.sql                   status CHECK widened + notes/resume_version
src/db/index.js                     updateApplication accepts notes/resume_version
src/routes/applications.js         /save /ignore + PATCH /:jobId
src/routes/profile.js              POST /parse-resume
src/routes/jobs.js                  ats/category/verified/remote/sort filters
src/public/index.html               new filter dropdowns + verified toggle
src/public/js/jobs.js               consumes new filters, Save/Ignore buttons
src/public/js/api.js                saveJob/ignoreJob/updateApplication + PATCH
src/public/css/style.css            label.chk styles
package.json                        pdf-parse + mammoth deps
CHANGES.md                          this entry
```

### How to run after pulling

```bash
npm install           # picks up pdf-parse + mammoth
npm start             # schema migrations run automatically
```

### Adding a new ATS

Drop a file into `src/services/ats/<name>.js` implementing
`{ key, displayName, fetch(company) }`. Register it by requiring at the top
of `src/services/ats/index.js`. Done — the runner picks it up.

### Adding a new role profile

Drop a file into `src/config/profiles/<id>.js` with the same shape as
`email-infrastructure.js`. Add it to the `AVAILABLE` map in
`src/config/profile.js`, then run with `ACTIVE_PROFILE=<id> npm start`.

---

## Session 5 — Categorised company directory + ATS discovery tooling

Two focused threads:
  1. Configuration restructure — companies grouped by domain, profile split
     into a `profiles/` directory, category-aware scoring adjustment.
  2. Phase-2 discovery tools — verified/unverified flags, richer ATS
     coverage, and a "never guess a slug" discovery helper.

### 1. Companies — `src/config/companies.js`

Flat array → categorised object keyed by domain:

```js
module.exports = {
  esp, marketingAutomation, coldEmail, crm, emailSecurity,
  cloudMessaging, saas, ecommerce, customerEngagement, emailValidation
}
```

Every row now carries the full metadata contract:

```js
{
  name, category, website, careers, ats, slug, country,
  remoteFriendly, priority, tier, verified, disabled
}
```

- `priority` is High / Medium / Low. `tier` (legacy 1/2/3) is derived.
- `verified` defaults **false** — no slug is trusted until the verifier
  probes its live endpoint. `disabled` is set automatically for any row
  missing `ats` + `slug`.
- Validation rules encoded in comments:
    - No duplicates or aliases (Sendinblue merged into Brevo).
    - No products / OSS as companies (KumoMTA, PowerMTA, Postfix, Listmonk,
      Mautic, Sendy are *skills*, not employers).
- Helpers: `getAllCompanies()`, `getCompanyCategory(name)`,
  `getCompaniesByPriority('High')`.

### 2. Profile — `src/config/profile.js` + `src/config/profiles/`

Active profile moved into `src/config/profiles/email-infrastructure.js`.
`src/config/profile.js` is now a tiny loader driven by
`process.env.ACTIVE_PROFILE` (default `email-infrastructure`). To add
another role (DevOps, AI, Data, Security), drop a file into `profiles/`
with the same shape — matcher / filter / dashboard consume it verbatim.

Profile updates:
- `targetTitles` — expanded to the full spec set (Email Infrastructure
  Engineer, SMTP Engineer, ESP Integration Engineer, Automation Engineer,
  DevOps Engineer (Email Infrastructure), Email Systems Administrator,
  Technical Support Engineer (Email Delivery), Solutions Engineer (Email
  Platform), etc.).
- `skills.infrastructure` — added Docker and Git.
- New `categoryAdjustments` map — signed modifier applied per
  company category (+5 for ESP / Email Validation, +4 Cold Email,
  +3 Cloud Messaging, +2 Customer Engagement / Marketing Automation,
  -2 CRM, -4 SaaS, -5 E-commerce). Final score clamped to 0..100.
- `autoApplyCategories` updated to the new display names.

### 3. Scoring — `src/utils/matcher.js`

- Applies `profile.categoryAdjustments[job.company_category]` after the
  weighted-sum, clamps to [0, 100].
- `breakdown.category` now surfaces the raw adjustment for tooltip
  transparency.

### 4. Keywords — `src/config/keywords.js`

`excludeTitleKeywords` extended with **UI Designer**, **UX Designer**,
**UI/UX Designer**, **Visual Designer**, **QA Engineer / Analyst /
Automation**, **Quality Assurance**, **SDET**, **Manual Tester**,
**Automation Tester**, **Test Engineer**. Duplicates removed.

### 5. Wiring — consumers of the new companies shape

- `src/services/companyPortals.js` iterates `getAllCompanies()` (the
  earlier array-spread stopped working when the module became an object).
- `src/public/js/jobs.js` `EMAIL_INFRA_CATEGORIES` updated to the new
  auto-apply category display names.
- `src/auto-apply/engine.js` + `fillApplication.js` already read from
  `matchingProfile.autoApplyCategories` — no code change needed.

### 6. ATS verification — `scripts/autoDetect.js` (extended)

- Added probes for **Teamtailor** (`<slug>.teamtailor.com/jobs.json`),
  **Personio** (`<slug>.jobs.personio.com` HEAD-check), **BambooHR**
  (`<slug>.bamboohr.com/jobs/embed2.php?json=1`). **Workday** is stubbed
  — its tenants are per-company and can't be discovered from just a name.
- New `validateCareersUrl(url)` — HEAD-fetches, follows redirects, and
  infers ATS + slug from the *final* URL host. So companies that redirect
  `careers.example.com → boards.greenhouse.io/foo` are auto-classified.
- New `inferAtsFromUrl(url)` — pure URL → { ats, slug } inference used
  by both the verifier and the discovery tool.
- New CLI flag: `--url <careers-url>` for one-off URL validation.

### 7. Bulk verification — `scripts/verify-companies.js` (rewritten)

Reads companies from `src/config/companies.js` instead of a hardcoded
CANDIDATES list. For each row:
  1. Probes the declared ATS/slug. Verified if the endpoint responds
     (0 jobs still counts — the board exists, it's just empty).
  2. If the declared probe fails **or** no slug is declared, falls back
     to `autoDetect(name)` and reports what it *would* enable.
  3. Cross-checks the `careers` URL and flags mismatches where the URL
     host implies a different ATS than the declared config.

Output:
  - Markdown report (verified / ready-to-enable / mismatches / broken).
  - `scripts/verified-companies.json` — machine-readable per-row diff of
    what would flip in `companies.js` (`verified` and `disabled` fields).

Flags: `--category=esp,coldEmail` (narrow scope),
`--company="HubSpot"` (single row), `--only-unverified` (skip already
green rows). `--apply` is reserved for a future code-writer; currently
prints a warning and writes the JSON only. The script **never** mutates
`companies.js` on its own.

Real find from the first run: my ActiveCampaign entry (guessed from
memory) was on `greenhouse/activecampaign` (404). The verifier flagged
the failure and proposed `lever/activecampaign` (17 jobs). This is the
scenario the tool exists to catch.

### 8. Company discovery — `scripts/discoverCompany.js` (new)

`node scripts/discoverCompany.js "Company Name" [--category=... --priority=... --country=...]`

Steps:
  1. Try common careers-URL patterns (`careers.<slug>.com`,
     `<slug>.com/careers`, `boards.greenhouse.io/<slug>`,
     `<slug>.teamtailor.com`, etc.) — HEAD-checked. **Advisory only**:
     the ATS/slug from a URL match is NOT trusted because many ATSes
     serve a generic page for unknown slugs.
  2. Run `autoDetect(name)` — only source authoritative for ATS/slug.
  3. If autoDetect succeeded, print a ready-to-paste config entry with
     the discovered ATS/slug + the earlier careers URL. Suggested
     `priority` defaults to `Medium` unless overridden.
  4. If autoDetect failed, print "no verified ATS found — do NOT add
     with a guessed slug" and exit non-zero.

Also supports `--url <careers-url>` to seed from a known URL.

The tool NEVER writes to `companies.js`. Every entry must be
human-reviewed. Even after `discoverCompany` succeeds, its output is
paste-in-yourself and `verified` is left `false` — running
`verify-companies.js --company="Name"` after paste is what promotes it.

### 9. Files touched this session

```
src/config/profile.js                          → thin loader
src/config/profiles/email-infrastructure.js    NEW — role profile
src/config/companies.js                        REWRITTEN — categorised
src/config/keywords.js                         excludeTitleKeywords extended
src/utils/matcher.js                           categoryAdjustments + clamp
src/services/companyPortals.js                 getAllCompanies()
src/public/js/jobs.js                          new category set
scripts/autoDetect.js                          Teamtailor/Personio/BambooHR + URL validator
scripts/verify-companies.js                    consumes config, produces diff
scripts/discoverCompany.js                     NEW — one-off discovery
CHANGES.md                                     this entry
```

### 10. How to use the new tooling

```bash
# Verify everything in the config
node scripts/verify-companies.js

# Narrow scope
node scripts/verify-companies.js --category=esp,coldEmail

# Discover one company (never writes to config)
node scripts/discoverCompany.js "Klaviyo" --category=marketingAutomation --priority=Medium --country=US

# Or from a URL
node scripts/discoverCompany.js --url https://boards.greenhouse.io/twilio --category=esp

# Then paste the printed entry into src/config/companies.js and run
node scripts/verify-companies.js --company="Klaviyo"
# to flip verified=true.
```

---

## Session 4 — Email Infrastructure & Deliverability refactor

Session theme: retarget the aggregator from generic MERN/backend jobs to
**Email Infrastructure, Deliverability, SMTP, Marketing Automation, and
Messaging Infrastructure** roles. Architecture reused end-to-end; every
config, matcher, and UI copy point updated.

### 1. Profile — `src/config/profile.js`

- `role` → `Email Infrastructure Engineer`, `yearsOfExperience` → **2**.
- `targetTitles` replaced with the email-infra title set (Email
  Infrastructure Engineer, Email Deliverability Engineer, SMTP Engineer,
  KumoMTA / PowerMTA Engineer, Marketing Automation Engineer, ESP
  Integration Engineer, Messaging Engineer, Mail Server Engineer, etc.).
- `skills` **split into two buckets** (`deliverability` and
  `infrastructure`) so scoring can weight them independently — matches
  the new 40 / 15 % split.
- New `weights` block (Title 35 · Deliverability 40 · Infrastructure 15
  · Experience 5 · Location 5 = 100). Change here and the matcher
  respects the new weights automatically.
- `minMatchScore` → **50** (dashboard filter), `autoApplyMinScore` →
  **80** (auto-apply threshold).
- New `autoApplyCategories` — set of company categories eligible for
  auto-fill / auto-apply (Email Service Provider, Marketing Automation,
  Cloud Email Platform, Infrastructure & Messaging, MarTech).
- `preferredLocations` expanded to Remote + India + APAC.

### 2. Keywords — `src/config/keywords.js`

- `jobRoleKeywords` rewritten around email-infra titles (deliverability,
  SMTP, KumoMTA, PowerMTA, marketing automation, messaging engineer,
  mail server, etc.).
- New positive keyword buckets exported for reuse in scoring / analysis:
  `criticalKeywords` (SPF/DKIM/DMARC/BIMI/MX/warmup/rotation/…),
  `infrastructureKeywords` (AWS SES, Lambda, Kafka, Snowflake, Postgres,
  Redis, RabbitMQ, Bash, Linux), `developmentKeywords` (Node.js, Python,
  REST API, Webhooks, TS), `marketingKeywords` (ESP, CRM), and
  `monitoringKeywords` (Grafana, Prometheus, CloudWatch).
- `seniorLevelKeywords` retained (senior, principal, staff, director,
  VP, chief, …). These reject the title unless manually overridden.
- `excludeTitleKeywords` replaced with the new negative list — graphic
  designer, SEO, digital marketing executive, content writer, HR /
  recruiter / sales, customer support / BPO, data entry, manual tester,
  Android / Flutter / React Native, game roles.
- `experienceConfig` → **`{ preferredYears: 2, minYears: 1, maxYears: 3 }`**.

### 3. Companies — `src/config/companies.js`

- Rewritten as a categorised list with **`category` on every row** and
  a `disabled: true` flag for entries whose ATS / slug hasn't been
  verified. Categories: Email Service Provider, Marketing Automation,
  CRM, Cloud Email Platform, Email Security, Infrastructure & Messaging,
  E-commerce Platform, MarTech.
- Known-good slugs enabled: **Twilio, HubSpot, Klaviyo, Braze, Iterable,
  ActiveCampaign, Freshworks, MoEngage, Shopify, BigCommerce, Segment**.
  All other entries ship `disabled: true` — run `node
  scripts/verify-companies.js` (or `node scripts/autoDetect.js "<name>"`)
  to discover slugs, then flip the flag.
- New helper `getCompanyCategory(name)` — case-insensitive lookup used
  by generic job sources (Remotive, Naukri, etc.) to tag scraped jobs
  from tracked companies.

### 4. Scoring — `src/utils/matcher.js`, `skillMatcher.js`, `scoring.js`

- `matcher.matchJob(job)` now returns per-bucket detail:
  `matchedDeliverability`, `missingDeliverability`,
  `matchedInfrastructure`, `missingInfrastructure`,
  `deliverabilityScore`, `infrastructureScore`, `breakdown`.
- Weights are read from `profile.weights` — one place to tune.
- `skillMatcher.SKILLS` retuned around email-infra positives (KumoMTA
  35, PowerMTA 30, SMTP 25, deliverability 30, SES 20, SPF/DKIM/DMARC
  12 each, MTA/BIMI/DNS, etc.) with negative weights on graphic
  designer / SEO / sales / BPO / Android / Flutter / RN.
- `scoring.scoreJob(job)` is now a thin wrapper over `matchJob(job).score`
  so the DB `score` column stays aligned with the dashboard's match.

### 5. Filter — `src/utils/filter.js`

- Experience band now 1..3 yrs (from `experienceConfig`). Anything
  scoring `X+ years > 3` is rejected; ranges must overlap [1..3].
- Senior 5+, Principal, Staff, Director, VP rejected via
  `seniorLevelKeywords` (unchanged mechanism, updated intent).
- Wrong-domain title rejection now uses the new negative list
  (Android / Flutter / RN, game roles, graphic designer, SEO, HR,
  BPO, data entry, manual tester, sales roles).
- `extractExperience()` fallback returns `preferredYears yrs`.

### 6. DB schema — `src/db/schema.sql` + `src/db/index.js`

Additive migration — no destructive changes.

New columns on `jobs`:
- `matched_skills JSONB`, `missing_skills JSONB`
- `company_category TEXT`
- `deliverability_score INTEGER`, `infrastructure_score INTEGER`

`upsertJobs()` writes all five; on conflict it preserves an existing
non-empty `company_category` (won't blow away a category set by
CompanyPortals with an empty from a generic source refetch).

### 7. Routes — `src/routes/jobs.js`

- `enrich()` computes `matchJob(...)` at fetch time and stamps
  `matched_skills`, `missing_skills`, `deliverability_score`,
  `infrastructure_score`, `company_category`, `score` on every job
  before upsert. Legacy sources auto-inherit the fields.
- GET /api/jobs response now includes `matched_deliverability`,
  `matched_infrastructure`, `missing_deliverability`,
  `missing_infrastructure`, `deliverability_score`,
  `infrastructure_score`, `company_category`, `autoApplyMinScore`.
- Sort by `match_score` DESC (unchanged behavior; matches the spec).

### 8. Auto-Apply eligibility — `src/auto-apply/engine.js` + `fillApplication.js`

- Engine now requires **`match ≥ autoApplyMinScore` AND
  `company_category ∈ autoApplyCategories`**. Non-eligible jobs are left
  alone (not marked skipped) so they can be reviewed manually.
- Renamed shadowing `profile` → `matchingProfile` / `dbProfile` inside
  the engine to keep the config vs. DB profile distinction obvious.
- `POST /api/applications/:jobId/auto-fill` accepts `?force=1` to bypass
  the eligibility check for one-off overrides.

### 9. Dashboard — `src/public/index.html`, `js/jobs.js`, `js/api.js`, `css/style.css`

- Page title / logo updated to "Email Infra Jobs".
- **New columns**: Match · **Role** · Company · Experience ·
  **Deliverability Skills** · **Missing Skills** · Location · Posted ·
  Apply · **Auto Fill** (Playwright).
- **Hover tooltip** on the match badge now shows: Reason,
  Breakdown (title / deliv / infra / exp / loc), Category,
  Deliverability matches, Infrastructure matches, Missing.
- Auto-Fill button is only enabled when match ≥ 80 AND category ∈
  email-infra. Ineligible jobs render `Auto-Fill*` with a confirm prompt
  and a `?force=1` request.
- Match filter dropdown updated to 50 / 60 / 70 / 80 (default 50; 80
  labelled "auto-apply").

### 10. Docs — README.md

- Rewritten headline + feature bullets around Email Infrastructure &
  Deliverability. Configurable-values checklist added. Auto-Fill /
  Auto-Apply sections mention category gate + override.

### 11. Files changed this session

```
src/config/profile.js                  REWRITTEN — email infra profile + weights + categories
src/config/keywords.js                 REWRITTEN — email infra positives + negatives
src/config/companies.js                REWRITTEN — categorised, most disabled pending verify
src/utils/skillMatcher.js              REWRITTEN — email infra weighted patterns
src/utils/matcher.js                   REWRITTEN — deliverability + infra buckets, breakdown
src/utils/scoring.js                   trimmed — thin wrapper over matchJob
src/utils/filter.js                    1..3 yr band, new negative list
src/db/schema.sql                      +5 columns (matched/missing skills, category, deliv/infra scores)
src/db/index.js                        upsertJobs writes new fields
src/services/companyPortals.js         company_category tagged on every job
src/routes/jobs.js                     enrich computes match at fetch time; API response fields
src/routes/applications.js             auto-fill route honors ?force=1
src/auto-apply/engine.js               category + min-score gate
src/auto-apply/fillApplication.js      category + min-score gate (with force override)
src/public/index.html                  new copy, match dropdown
src/public/js/jobs.js                  new column set + tooltip
src/public/js/api.js                   API.autoFill(id, { force })
src/public/css/style.css               .sub / .muted / .btn-secondary
README.md                              email infra rewrite
CHANGES.md                             this entry
```

### 12. What to run after pulling

1. Restart the server — schema is idempotent, new columns auto-add.
2. `POST /api/jobs/fetch` — refresh so the new match fields land in the DB.
3. Optional: `node scripts/verify-companies.js` to discover ATS slugs
   for the disabled entries in `src/config/companies.js`, then flip
   `disabled: false`.
4. Existing jobs upserted before this session have the new columns
   empty until they're refetched.

---

## Session 3 — Profile-driven matching + Playwright auto-fill + UI polish

Session theme: narrow the pipeline from "any tech job" to "jobs that match
*this user's* resume," and wire up a one-click Playwright auto-fill that
stops before submit.

### 1. Hours filter reduced to 24h / 48h only

- **`src/public/index.html`** — hours dropdown now shows only
  `Last 24h` and `Last 48h` (default 48h). Older 3-day / 7-day /
  30-day options removed.
- **`src/routes/jobs.js`** — `GET /api/jobs` default changed from
  `hours=168` → `hours=48`.

### 2. Experience filter tightened to strict 1-year match

- **`src/config/keywords.js`** — `experienceConfig` now
  `{ minYears: 1, maxYears: 1 }` (was 1–3).
- **`src/utils/filter.js`** — `isRightExperienceLevel` rewritten:
  range match requires overlap with [1,1]; `X+ years` rejected if
  `X > 1`; single `X years` must equal 1. Ranges like "0-2", "1-3",
  "1+" all pass (they overlap 1).
- **New helper `extractExperience(title, text)`** — returns a
  display label (`"1 yr"`, `"0-1 yr"`, `"1+ yrs"`, etc.) for the UI.
  Fallback infers from seniority keywords: Junior/Entry/Associate/
  Graduate → `0-1 yr`; default → `1 yr` (since all shown jobs passed
  the 1-year filter).

### 3. Experience column in UI table

- **`src/public/js/jobs.js`** — new **Experience** column between
  Company and Location.
- **`src/routes/jobs.js`** — attaches `experience` label to every job
  in the API response via `extractExperience`.

### 4. `filterJobs` now runs on the main `GET /api/jobs`

Previously only the Excel export applied the hard role/experience
filter. The dashboard showed raw DB rows. Now:

```
db.getJobs(...)  →  filterJobs(...)  →  matchJob(...)  →  threshold  →  sort  →  paginate
```

### 5. Title-based exclusion list

**`src/config/keywords.js`** — new `excludeTitleKeywords` array, wired
into `filterJobs`. Drops titles containing:

- **Sales / non-eng**: enterprise sales, sales engineer, solutions engineer,
  technical writer / support / recruiter / account / PM
- **Mobile**: android, ios developer, flutter, kotlin, swift
- **Non-MERN stacks**: laravel, php, shopify, .net, asp.net, c#, rails,
  django, salesforce, sap
- **Niche**: experian, powercurve, neo4j, graph database, mainframe,
  cobol, abap
- **Game / XR**: ar/vr, vr developer, game developer/engineer/designer,
  unity developer, unreal
- **QA / Test**: qa engineer / developer / automation / analyst,
  quality assurance, test engineer, sdet, automation tester
- **Frontend-only / UI-only**: frontend developer/engineer, ui
  developer/engineer, ux engineer, ui/ux, web designer

### 6. Profile-driven job matcher

Matching is now resume-aware, not just keyword-gated.

- **NEW `src/config/profile.js`** — matching config (non-PII, source-
  controlled). Fields: `role`, `yearsOfExperience`, `targetTitles`,
  `skills` (each with patterns + weight + critical flag),
  `preferredLocations`, `minMatchScore` (display threshold, default 40),
  `autoApplyMinScore` (auto-apply threshold, default 70).
- **NEW `src/utils/matcher.js`** — `matchJob(job)` returns
  `{ score, matchedKeywords, missingKeywords, reason, breakdown }`.
  Score = title (0..40) + skills (0..40) + exp (0..10) + location (0..10).
  Exact-match regex patterns only — no synonym expansion.
- **`src/routes/jobs.js`** — integrates `matchJob` + threshold + sort
  desc. Each job response now carries `match_score`, `matched_keywords`,
  `missing_keywords`, `match_reason`, `match_breakdown`.
  `?minScore=` query param overrides default.

### 7. DB schema: `description` column for better matching

Title-only matching misses skills. Added persistent description storage.

- **`src/db/schema.sql`** — `description TEXT DEFAULT ''` column +
  idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` so existing
  DBs migrate on startup.
- **`src/db/index.js`** — `upsertJobs` writes `description`. On conflict
  keeps existing non-empty description (won't blow away good data with
  empty payload from a less-rich source).

### 8. CompanyPortals — ETag caching + global concurrency cap

Reduces redundant work on 6×/day cron runs.

- **`src/services/companyPortals.js`**:
  - In-memory `Map<url, {etag, lastModified}>` per-process.
  - New `conditionalGet(url)` sends `If-None-Match` / `If-Modified-Since`.
    On 304, adapter short-circuits — no parse, no scoring, no DB upsert.
  - All 5 ATS adapters (Greenhouse, Lever, Ashby, SmartRecruiters) use it.
    Workable stays POST (ETags rarely honored on POST).
  - Global `p-limit(4)` cap across companies. Combined with existing
    per-host cap (2 in `httpClient`), max 4 companies in flight total.

### 9. Company config — 4 India-focused scale-ups added (total 25)

**`src/config/companies.js`**:

| Company | ATS | Slug |
|---|---|---|
| Postman | greenhouse | `postman` |
| Chargebee | greenhouse | `chargebee` |
| GoKwik | lever | `gokwik` |
| Freshworks | workable | `freshworks` |

(Verify slugs — Freshworks in particular may self-host rather than use
Workable. Check logs for `portal fetch failed` after first run.)

### 10. Auto-apply engine — match-score threshold

**`src/auto-apply/engine.js`** — after `filterJobs`, now also requires
`matchJob(job).score >= profile.autoApplyMinScore` (default 70). Sorts
candidates by match desc before applying. Log line now shows:
`N unapplied, M pass filters, K ≥ match 70`.

### 11. Playwright auto-fill (new feature)

One-click auto-fill that opens the job in Playwright, fills fields,
uploads resume, and **stops before submit**.

- **NEW `src/auto-apply/smart-filler.js`** — field-strategy module. For
  each known field, tries in order:
  1. `page.getByLabel(re)`
  2. `page.getByPlaceholder(re)`
  3. `page.getByRole('textbox', { name: re })`
  4. `input[name~=…] / textarea[name~=…]` fallback

  Logs every attempt (`✓ field via strategy` / `✗ field: reason`).
  Handles `<select>` via `selectOption({label})`. Checkbox/radio
  **intentionally skipped** — almost always consent/EEO questions that
  require a human to read. Drop in per-ATS handlers later.

  Fields: `full_name`, `first_name`, `last_name`, `email`, `phone`,
  `location`, `linkedin`, `github`, `portfolio`, `current_company`,
  `years_of_exp`, `cover_letter`.

- **NEW `src/auto-apply/fillApplication.js`** — orchestrator.
  `autoFillJob(jobId)`:
  1. Loads job from DB, reads PII from `db.getProfile()` (`user_profile`
     table), merges `yearsOfExperience` from `src/config/profile.js`.
  2. Refuses to run if DB profile missing name/email.
  3. Uses existing `getPage()` from `src/auto-apply/browser.js`
     (persistent context, `headless=false`) — no second browser.
  4. `page.goto(apply_link)` → `smartFill` → `uploadResume` (existing
     util — uses `setInputFiles`).
  5. Writes `applications` row as `status=applying`, `strategy=auto-fill`,
     and an `application_logs` entry.
  6. Returns `{ filled, resumeUploaded, log, instructions,
     waitingForUserSubmit: true }`. User reviews the open window and
     clicks Submit manually.

- **`src/routes/applications.js`** — new route:
  `POST /api/applications/:jobId/auto-fill`.
- **`src/public/js/api.js`** — `API.autoFill(jobId)`.
- **`src/public/js/jobs.js`** — new **Auto-Fill** button in the Actions
  column (next to Applied / Skip). Alerts a summary after fill.

### 12. UI polish — match column, tooltip, pagination, filters

- **`src/public/js/jobs.js`**:
  - New **Match** column (first col). Color-coded badge:
    green ≥70 / yellow ≥50 / red <50. Native `title` tooltip shows
    Reason + Matched + Missing keywords.
  - **Pagination** — `loadJobs(page)` paginates at 50/page. Renders
    `← Prev | Showing X-Y of N · Page X of Y | Next →` below the table.
- **`src/public/index.html`** — new **minScore** dropdown (Any / 40 /
  60 / 70 / 80) lets you live-change the match threshold.
- **`src/public/css/style.css`** — styles for `.match-badge`,
  `.match-high/mid/low`, `.pagination`, `.page-info`.

### 13. Files changed / added this session

```
src/public/index.html                 hours filter reduced; minScore dropdown added
src/public/css/style.css              match-badge + pagination styles
src/public/js/jobs.js                 match column, tooltip, pagination, auto-fill btn
src/public/js/api.js                  API.autoFill added
src/config/keywords.js                excludeTitleKeywords (big list); exp → 1-year
src/config/profile.js                 NEW — matching profile (non-PII)
src/config/companies.js               +4 companies (Postman, Chargebee, GoKwik, Freshworks)
src/utils/filter.js                   1-year filter; extractExperience; excludeTitle check
src/utils/matcher.js                  NEW — matchJob()
src/services/companyPortals.js        ETag cache + p-limit(4)
src/routes/jobs.js                    filterJobs on main API; matcher + threshold + sort
src/routes/applications.js            POST /:jobId/auto-fill route
src/db/schema.sql                     description column (+ idempotent ALTER)
src/db/index.js                       upsert writes description
src/auto-apply/engine.js              autoApplyMinScore threshold
src/auto-apply/smart-filler.js        NEW — Playwright locator strategies
src/auto-apply/fillApplication.js     NEW — auto-fill orchestrator
```

### 14. Breaking-ish notes

- **`profile.experienceYears` → `profile.yearsOfExperience`** —
  renamed across `config/profile.js`, `utils/matcher.js`,
  `routes/jobs.js`, `auto-apply/fillApplication.js`.
- Default response `sort` for `GET /api/jobs` is now `"match"` (was
  `"score"`). The DB `score` column is still computed at upsert but
  no longer drives the dashboard ordering.
- Jobs below `minMatchScore` (default 40) are **hidden** from the
  dashboard. If the list looks empty, drop the threshold via the new
  dropdown or pass `?minScore=0`.

### 15. How to use the new auto-fill

1. Fill `/profile.html` — especially name, email, phone, LinkedIn,
   GitHub, and upload a resume. All PII lives in the `user_profile`
   DB row, **never** in `src/config/profile.js`.
2. Click **Auto-Fill** on any job in the dashboard.
3. A Chromium window opens (persistent context — logins stick).
4. Fields fill in front of you; resume uploads via `setInputFiles`.
5. Review the form, click Submit manually in the browser window.
6. Back in the dashboard click **Applied** to mark the job done.

### 16. What's still deferred

1. ATS-specific handlers (Greenhouse/Lever/Workday selector overrides).
   `FIELD_PATTERNS` in `smart-filler.js` is a single flat map — drop in
   per-hostname overrides next.
2. Checkbox/radio handling beyond select — currently skipped on
   purpose (consent/EEO). Add a policy layer later.
3. Slug verification for the 4 new companies — watch logs on first
   cron tick.
4. The matching config (`src/config/profile.js`) is static. A "Tune
   weights" UI could expose `skills[].weight` live.
5. Descriptions back-fill — existing rows have empty `description`
   until they're refetched. New rows from CompanyPortals and other
   description-aware adapters populate it automatically.

---

## Session 2 — Production-grade upgrade (Postgres + ranking + robustness)

Massive rewrite. Migrated from SQLite to Postgres, added ranking,
structured logging, retries, and rate limiting.

### 1. Postgres migration (replaces SQLite)

- **`package.json`** — added `pg`, `pino`, `pino-pretty`, `p-limit@3`, `p-retry@4`.
- **`.env.example`** — new file. You must create `.env` from this:
  ```
  DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/job_aggregator
  PORT=3000
  LOG_LEVEL=info
  ```
- **`src/db/schema.sql`** — full Postgres DDL. New columns on `jobs`:
  `external_id`, `normalized_title`, `company_tier`, `country`, `remote`,
  `score`, `tags` as JSONB. New indexes on `source`, `(source, external_id)`,
  `posted_date`, `score`, `fetched_at`, `remote`, `country`, `created_at`.
- **`src/db/index.js`** — full async rewrite with `pg.Pool`. New helpers:
  `init()`, `countJobs()`, `updateApplicationByJobId()`. `getJobs()` now
  takes `remote`, `country`, `hours`, `sort`, `limit`, `offset`.
- **Applications status enum widened**:
  `new | pending | applying | applied | failed | skipped | ignored | interview`.
- **`src/index.js`** — `await db.init()` on startup, clean SIGINT/SIGTERM
  shutdown.

### 2. New utilities (`src/utils/`)

| File | Purpose |
|---|---|
| `logger.js` | `pino` structured logger (pretty in dev, JSON in prod) |
| `httpClient.js` | axios wrapper: 15s timeout, 3× retry w/ exponential backoff, per-host concurrency cap (2). Skips retry on 4xx except 408/429. |
| `skillMatcher.js` | Weighted regex matcher. Positive weights for node/java/backend/spring/go/python/microservices/etc. Negative weights for frontend/intern. Returns `{ score: 0..100, matched, normalized }`. |
| `scoring.js` | Final job ranking: `title(50) + skills(30) + recency(15) + companyTier(5)`. |

Ranking smoke test (verified working):

```
Senior Backend Engineer, Node.js       -> 38
Java Backend Developer (Spring Boot)   -> 34
Frontend Engineer, React               -> 20
Marketing Intern                       -> 16
```

Relative ordering is correct. Absolute numbers are compressed because
`MAX_POSSIBLE` sums all positive keywords — no real job hits everything.
Tune weights later if desired.

### 3. Company portal integration

- **`src/config/companies.js`** — 21 companies, each tagged with
  `tier` + `ats` + `slug`. Tier 1 = well-funded, 500+ employees (Stripe,
  Airbnb, DoorDash, Instacart, Coinbase, Robinhood, Dropbox, Reddit,
  Affirm, GitLab, Datadog, Brex, Gusto, Rippling, Canva, Netflix, Plaid,
  Notion). Tier 2 = Ramp, Vercel, Retool.
- **`src/services/companyPortals.js`** — uses `httpClient`, emits
  `external_id`, infers `remote`/`country` from location string, computes
  `score` at fetch time, drops jobs with skill score < 25.

Supported ATSes (via public APIs, no scraping):
- Greenhouse
- Lever
- Ashby
- SmartRecruiters
- Workable

### 4. Routes — async + pagination + filters

- **`src/routes/jobs.js`** — async. `GET /api/jobs` now accepts:
  - `page`, `limit` (max 200)
  - `sort=score|date|recent` (default `score`)
  - `remote=true`
  - `country=IN`
  - `hours=48` (default)
  - `source`, `status`, `search`
  - Response shape: `{ page, limit, total, count, sort, filters, jobs }`
  - Legacy services (the 15 existing ones) get auto-enriched with
    `external_id`/`remote`/`score` by `enrich()` before insert.
- **`src/routes/applications.js`** — async. New endpoint:
  `PATCH /api/applications/:jobId/status  body: { status }`
  accepts the widened status enum.
- **`src/routes/profile.js`** — async.

### 5. Scheduler — hourly cleanup (replaces midnight full-delete)

`src/scheduler/index.js`:

| Cron | What it does |
|---|---|
| `0 6,10,14,18,22 * * *` | 4-hourly incremental fetch (unchanged) |
| **`5 * * * *`** | **NEW: hourly purge of jobs >48h old** |
| `0 0 * * *` | Midnight: full refetch + purge (kept as safety net) |
| `30 10 * * 1-5` | Weekday auto-apply batch (unchanged) |

Purge preserves jobs that already have `applied` or `interview` status.

### 6. Auto-apply engine

- **`src/auto-apply/engine.js`** + **`strategies/base.js`** — all DB
  calls are now `await`. Uses `createApplication()`'s returned ID
  instead of re-querying. Error path uses `updateApplicationByJobId()`.

### 7. Files changed / added this session

```
package.json                        deps updated
.env.example                        NEW
src/db/schema.sql                   REWRITTEN for Postgres
src/db/index.js                     REWRITTEN async pg
src/utils/logger.js                 NEW (pino)
src/utils/httpClient.js             NEW (retry+timeout+limit)
src/utils/skillMatcher.js           NEW (weighted regex)
src/utils/scoring.js                NEW (ranking)
src/config/companies.js             tiers added
src/services/companyPortals.js      rewritten w/ score + external_id
src/routes/jobs.js                  async + pagination + filters
src/routes/applications.js          async + PATCH status
src/routes/profile.js               async
src/scheduler/index.js              hourly cleanup + pino
src/auto-apply/engine.js            async
src/auto-apply/strategies/base.js   async
src/index.js                        db.init + graceful shutdown
```

### 8. How to run (after this session)

```bash
# 1. Install & start Postgres locally, then:
psql -U postgres -c "CREATE DATABASE job_aggregator;"

# 2. Create .env from .env.example, fill in your Postgres creds.
cp .env.example .env

# 3. Install deps (already done in this session).
npm install

# 4. Start — tables auto-create on first boot.
npm start
```

### 9. What was NOT done this session (picked up tomorrow)

These are deliberately deferred to avoid touching too much in one round:

1. **Rewriting the 15 legacy portal services** (`remotive.js`,
   `linkedin.js`, `naukri.js`, `indeed.js`, etc.) to use `httpClient`
   and emit `external_id` natively. They currently work via `enrich()`
   in `routes/jobs.js` but use their own axios calls with no retry /
   rate-limit. Pick them off one by one.
2. **Dashboard UI updates.** The old `src/public/js/jobs.js` reads
   `data.total_in_db` but the new API returns `data.total`. The stats
   card will likely go blank. Also no UI for new filters: `remote`,
   `country`, `sort`, `page`, status `new/ignored/interview`.
3. **Verify ATS slugs in `src/config/companies.js`**. I guessed. Hit
   each ATS API URL in a browser (see #3 above) and swap any 404s.
4. **Tune skill-matcher weights** if the score compression matters.
   Currently real jobs top out around 40–60; that's fine for ordering
   but looks low in UI. Could rescale so top-scoring jobs hit 90+.
5. **Notifications (#12 from the original list)** — explicitly skipped.
   If you want daily email digests later, we'd add `nodemailer` + an
   SMTP config block in `.env`.
6. **Postgres full-text search (`tsvector`)** on `normalized_title +
   description` — would replace `ILIKE` search with something much
   faster at scale. Not needed yet.
7. **Rate-limit `fetchAllJobs`** so it can't be hammered via
   `POST /api/jobs/fetch` — currently anyone who hits that endpoint
   triggers a full crawl.
8. **Tests.** Nothing automated right now. At minimum: unit tests for
   `skillMatcher` and `scoring`, integration tests for `db/index.js`
   against a disposable Postgres.

### 10. Known caveats / things to watch

- **Score compression** — see #4 above. Cosmetic.
- **`enrich()` in `routes/jobs.js`** is a shim for legacy services.
  Once their services are rewritten, delete it.
- **Hourly cleanup interacts with the 4-hourly fetch** — fine, but
  means a job that was posted 47h ago may vanish within the next hour
  even if it's still technically in the window. Acceptable.
- **`pg` pool size = 10.** Bump in `db/index.js` if concurrency climbs.

---

## Session 1 — Initial 48h + midnight refresh + company portals

(Everything below is from the first session, kept for history.)

### 1. 48-hour filter is now the default

Only jobs posted in the last 48 hours are shown. Older filter options
(7 days / 30 days) were removed from the UI.

- `src/routes/jobs.js` — `GET /api/jobs` and `GET /api/jobs/excel`
  default to `hours = 48`.
- `src/public/index.html` — dropdown reduced to a single "Last 48
  hours" option.

### 2. Daily auto-refresh at 12:00 AM

A new cron job ran every day at midnight: fetch fresh jobs from every
source, then delete jobs older than 48h. (Replaced in Session 2 with
an hourly purge; the midnight refresh is kept as a safety net.)

### 3. Multi-ATS company career-portal integration

Added `src/config/companies.js` and `src/services/companyPortals.js`.
Supported ATSes: Greenhouse, Lever, Ashby, SmartRecruiters, Workable.
All public APIs, no scraping.

### 4. DB helper added

`deleteJobsOlderThanHours(hours)` in `src/db/index.js`.

### 5. Legal notes

- Public ATS APIs are ToS-friendly.
- If we ever expand into HTML scraping (LinkedIn, Indeed, Naukri),
  check each site's `robots.txt` and ToS. LinkedIn and Indeed
  explicitly disallow scraping and have litigated it. Prefer partner
  APIs or third-party aggregators for those.
