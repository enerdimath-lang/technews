# Personal AI Job Finder — Email Infrastructure

A Node.js REST API + dashboard that acts as a **personal job finder for Email
Infrastructure roles**. It restricts discovery to 18 email-infra role families,
scores every match against your profile on six signals, and surfaces a short,
high-quality shortlist — the goal is **5–15 worth-applying jobs a day, not
hundreds of low-relevance ones**. Optional Playwright integration auto-fills
application forms and stops before submit.

## What it looks for

Discovery is restricted to these **18 role families** (`src/config/roleFamilies.js`):
Email Infrastructure Engineer · Email Deliverability Engineer · Deliverability
Specialist · SMTP Engineer · Email Platform Engineer · Email Systems Engineer ·
Messaging Engineer · Email Operations Engineer · Email Reliability Engineer ·
KumoMTA Engineer · PowerMTA Engineer · AWS SES Engineer · Marketing Automation
Engineer · Marketing Automation Specialist · CRM Engineer · Backend Engineer
(Messaging) · Backend Engineer (Email Systems) · Technical Email Specialist.

Everything else is **ignored by default** — pass `?allRoles=1` (or set
`ENABLE_EXTENDED_ROLES=1`) to widen the net deliberately.

## Ranking, badges & the daily queue

Each job's 0–100 match score blends six signals (weights in
`src/config/profiles/email-infrastructure.js`, sum to 100):

| Signal | Weight | Measures |
|---|---|---|
| Role | 30 | title lands in a target family (× family weight) |
| Skill (deliverability + infrastructure) | 25 + 10 | how many of your skills the JD asks for |
| Company Priority | 12 | High / Medium / Low / untracked |
| Experience | 8 | stated band fits your target years |
| Remote | 8 | remote posting (when `preferRemote`) |
| Location | 7 | posting in `preferredLocations` |

Every job earns a **badge**: **Apply Now** (90–100) · **High Priority** (80–89)
· **Good Match** (70–79). Below 70 is hidden by default. The **Daily Apply
Queue** (`/queue.html`, `GET /api/jobs/daily-queue`) shows the top 5–15
still-unapplied, in-scope jobs by score — your short-list for the day.

## Features

- **Six-signal matching** — every job is scored against `src/config/profile.js` (role families, weighted deliverability + infrastructure skills, company priority, experience, remote, location). Sub-70 jobs are hidden by default. Weights, thresholds, role families, badges, and the company directory all live in config.
- **Role-gated discovery** — only the role families of the two job profiles are surfaced: Email Infrastructure (18 families) and Backend & Automation (6). Each profile has its own scoring, and a job keeps its better score. Unrelated roles are ignored unless you opt in with `allRoles`.
- **Daily Apply Queue** — top 5–15 unapplied jobs by score, so you apply to the best 5–15 each day instead of scrolling hundreds.
- **240+ curated companies** across 12 categories — Email Infrastructure, ESP, Deliverability Tools, Marketing Automation, Cold Email, CRM, Email Security, Cloud Messaging, SaaS, E-commerce, Customer Engagement, Email Validation — each tagged with category · priority · verified · remoteFriendly · ATS · careers · country. The hand-verified base lives in `src/config/companies.js`; the bulk lives in `data/companies-directory.json` and is merged in. Polled via **9 public ATS APIs** (Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Teamtailor, BambooHR, Personio, Workday). Entries without a verified slug are `disabled: true` (never guessed); run `node scripts/verify-companies.js` to enable them, or `node scripts/discoverCompany.js "<name>"` to find one from scratch. `GET /api/companies/stats` returns a live directory rollup.
- **Application lifecycle tracking** — Saved · Applied · Auto-filled · Submitted · HR Screening · Technical Interview · Manager Interview · Final Interview · Offer · Rejected · Withdrawn. Notes + resume_version per application.
- **Resume parser** (PDF / DOCX) — `POST /api/profile/parse-resume` extracts name, email, phone, skills, titles, locations and produces a diff against the stored profile. Never overwrites — additive merge only.
- **Company Management CLI** — `npm run company:add "Klaviyo"` discovers, verifies, categorises, dedups and appends without editing source files. All mutations land in `data/companies-overlay.json`; the base config in `src/config/companies.js` stays untouched. Also: `company:verify`, `company:update`, `company:disable`, `company:enable`, `company:remove`, `company:list`, `company:export`, `company:import`.
- **Job Intelligence Engine** — for every job, a per-row report explains WHY it matched: recommendation (Apply Immediately → Skip), interview readiness (Ready → Not Suitable), score breakdown, matched/missing skills, required technologies, study topics, and templated summary. Rules + templates live in `src/config/intelligence.js` — no AI, deterministic.
- **Resume Tailoring Engine** — one-click "Generate Tailored Resume" per job. Reorders skills and experience bullets from the master resume to emphasise matched keywords, surfaces gaps as suggestions, computes ATS keyword coverage, saves as a versioned entry in `resume_versions`. **Never invents skills, projects, or dates.** Every version carries an `integrity.invented: false` stamp. Download as HTML or plain text.
- **10 job boards** (Remotive, Himalayas, LinkedIn, Internshala, etc.) on top of the company portals — surface email infrastructure, backend and automation roles.
- **1–3 year experience band** (preferred 2 yrs) + hard rejection of Senior 5+, Principal, Staff, Director, VP unless explicitly overridden — see `src/config/keywords.js`.
- **Region-aware** — `?region=india` keeps India-based jobs and India-friendly remote jobs only.
- **Auto-Fill** (one-click Playwright) — opens the job, fills fields from your DB profile, uploads resume, **stops before submit**. Only eligible when match ≥ 80 AND company category is one of the email-infra buckets (override with `?force=1`).
- **Auto-Apply** engine with per-portal strategies (LinkedIn / Indeed disabled by default).
- **ETag caching + global p-limit(4)** for portal polls; conditional requests short-circuit unchanged boards.
- Excel export, scheduled fetch + purge cron, structured Pino logging.

## Job Sources

10 job boards + a unified Company Portals adapter (240+ curated companies, 9 ATSes):

| # | Source | Notes |
|---|---|---|
| 1 | Remotive | |
| 2 | Arbeitnow | |
| 3 | Jobicy | |
| 4 | Himalayas | |
| 5 | We Work Remotely | |
| 6 | HasJob | India-focused |
| 7 | HackerNews Who's Hiring | |
| 8 | LinkedIn | Public listings only |
| 9 | Internshala | |
| 10 | RemoteOK | Public API |
| 11 | Company Portals | Greenhouse/Lever/Ashby/SmartRecruiters/Workable/Teamtailor/BambooHR/Personio/Workday, 240+ companies |

Naukri, Indeed, Unstop, Startup.jobs and The Muse refuse automated access and are not fetched.

## Prerequisites

- **Node.js** v22.18+ (runs the TypeScript in `src/outbound/` without a build step)
- **PostgreSQL** database (local or hosted)
- **Playwright** (optional, for auto-apply feature): `npm install playwright && npx playwright install chromium`

## Outbound OS

Company discovery, DNS audits, pitch drafts, a paced email scheduler, a manual
LinkedIn queue and a 30-day revision plan, at `http://localhost:3000/os/`.

### Quickstart

1. `npm install && npm run setup:os` installs everything and builds the UI.
2. Copy the Outbound OS block from `.env.example` into `.env`. Only `DATABASE_URL` is needed to look around.
3. `npm start`, then open `/os/`. The tables and lessons are created on first start.
4. On **Companies**, search GitHub and Hacker News or drop in an Apollo CSV. Open a company, check the draft, press **Queue email**.
5. Set the SMTP values, restart, and press **Turn sending on**.

On a Linux VPS, run steps 1-3 under systemd or pm2. It listens on that
machine only; use `ssh -L 3000:localhost:3000 you@server`.

### Rules the scheduler enforces

| Rule | Detail |
|---|---|
| Window | Mon-Fri 09:00-11:30 in the recipient's timezone (`OUTBOUND_DEFAULT_TIMEZONE` if unknown) |
| Pace | One email, then a random 4-9 minute wait; at most 25 a day including follow-ups |
| Who | Only contacts you queued. Guessed addresses must be confirmed first |
| Follow-ups | Day 3 and day 7, stopped by a reply, bounce or do-not-contact |
| Circuit breaker | Stops when bounces exceed 3% of the last 100 sends. With few sends, one bounce is enough. Resuming starts a new count |
| Temporary errors | A 4xx is retried after an hour, three times at most |

**Replies.** Set the `IMAP_*` values in `.env` and the app checks that mailbox every
5 minutes, read-only. A reply stops follow-ups to the company, a "no" also blocks the
contact, and an out-of-office changes nothing. While the mailbox cannot be read,
follow-ups wait. Without IMAP, press **They replied** on the contact yourself, or the
follow-ups will still go out. For later bounces, post KumoMTA log records to
`/api/outbound/webhooks/kumomta` with the `x-webhook-secret` header.

### Where things live

- `src/outbound/config.ts`: `PITCH_FACTS`, the only claims a pitch may make. Keep it in step with the resume.
- `src/outbound/services/`: discovery, DNS audit and enrichment, pitches, CSV import, LinkedIn queue
- `src/outbound/jobs/emailScheduler.ts`: the scheduler
- `src/outbound/seed/learningPlan.ts`: the 90 lessons
- `src/db/migrations/003_outbound_os.sql` and `004_career_os.sql`: tables
- `web/`: React UI. `npm --prefix web run dev` for live reload, `npm run build:os` to publish

`npm test` runs the logic tests. Set `APP_TEST_DATABASE_URL` to a scratch database
(name containing "scratch" or "test") to also run the real server against it: it
rewrites the applications table there. Use a different one from the next. Set `OUTBOUND_TEST_DATABASE_URL` to a scratch
database to include the scheduler tests; they wipe that database's outbound tables.

## Today, Insights and backups

- **Today** (`/os/#today`): lessons, outreach and job targets for the day, follow-up nudges and replies. Set `DIGEST_EMAIL_TO` to also get new matches and follow-ups by email at `DIGEST_HOUR` (needs the SMTP values).
- **Insights** (`/insights.html`): weekly charts, the health of each job source, and backups.
- **Backups** are made daily with `pg_dump` into `data/backups` (or `BACKUP_DIR`), newest 14 kept. They cover the database, not `data/resume` or `.env`.
  - `npm run db:backup` makes one now.
  - `npm run db:restore -- <file> <new_database>` restores into a new database and never overwrites one.

## Installation

```bash
cd job-aggregator
npm install
```

## Configuration

Copy `.env.example` to `.env` and set your database URL:

```bash
cp .env.example .env
```

Required environment variables:

| Variable | Description | Required |
|----------|-------------|----------|
| DATABASE_URL | PostgreSQL connection string (e.g. `postgresql://user:pass@localhost:5432/jobdb`) | Yes |
| HOST | Address to listen on. Default `127.0.0.1` (this computer only) | No |
| APP_PASSWORD | Login for the whole app (any user name). Required when `HOST` is not local | No |
| ALLOWED_HOSTS | Extra host names the app may be opened under, comma-separated | No |
| CRON_TIMEZONE | Timezone of the daily schedule, e.g. `Asia/Kolkata`. Default: this computer's | No |
| AUTO_APPLY_ENABLED | `true` allows unattended auto-apply. Default off | No |
| PORT | Server port | No (default: 3000) |
| LOG_LEVEL | Logging level (debug/info/warn/error) | No (default: info) |
| NODE_ENV | Environment (development/production) | No |

### Tune your matching profile

Edit `src/config/profiles/email-infrastructure.js` to point matching at **your** email-infra stack — `role`, `yearsOfExperience`, `skills.deliverability` / `skills.infrastructure` (each with regex patterns + weight + critical flag), the six-signal `weights`, `skillSaturation`, `companyPriorityScores`, `preferredLocations`, `preferRemote`, `dailyQueue`, `autoApplyCategories`, and the thresholds below. Role scope (`targetTitles`) is derived from `src/config/roleFamilies.js` — edit that file to change what counts as in-scope:

| Threshold | Default | Effect |
|---|---|---|
| `minMatchScore` | **70** | Jobs below this are **hidden** by default (matches the lowest badged tier, "Good Match"). Lower via the UI dropdown or `?minScore=0`. |
| `autoApplyMinScore` | 80 | Auto-Fill / Auto-Apply only runs against jobs scoring ≥ this **and** in an email-infra category. |
| `dailyQueue` | 5–15 @ 70 | Size bounds + floor for the Daily Apply Queue. |

Configurable knobs (all in files, none hardcoded):

- **Role families (discovery scope)** — `src/config/roleFamilies.js` (18 families + patterns + context gates + extended opt-in set)
- **Badges** — `src/config/badges.js` (Apply Now / High Priority / Good Match cutoffs + `DEFAULT_MIN_SCORE`)
- **Company directory** — `data/companies-directory.json` (bulk) + `src/config/companies.js` (verified base)
- **Keywords / negatives** — `src/config/keywords.js` (critical, infrastructure, development, marketing, monitoring, negatives, seniority)
- **Scoring weights** — `profiles/email-infrastructure.js` `weights` (six signals, must sum to 100) + `skillSaturation` + `companyPriorityScores`
- **Experience limits** — `src/config/keywords.js` `experienceConfig` (min / max / preferred)
- **Auto-Apply threshold** — `profile.autoApplyMinScore`
- **Dashboard threshold** — `profile.minMatchScore` (default 70)
- **Daily Apply Queue** — `profile.dailyQueue` (min/max size + floor)
- **Preferred locations / remote** — `profile.preferredLocations`, `profile.preferRemote`

PII (name, email, phone, resume) lives in the `user_profile` DB row via `/profile.html` — **never** in `profile.js`.

## Usage

### Start the server

```bash
npm start
```

Server runs at `http://localhost:3000`

### Web Dashboard

Open `http://localhost:3000` in your browser to access the dashboard with:
- Job listings with filtering and search
- Application tracking
- Profile management
- Auto-apply controls

### API Endpoints

#### Jobs

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/jobs` | GET | Fetch scored jobs (default: role-gated, match ≥ 70) |
| `/api/jobs/daily-queue` | GET | Top 5–15 unapplied in-scope jobs by score |
| `/api/jobs/fetch` | POST | Trigger fresh fetch from all sources |
| `/api/jobs/excel` | GET | Download every job matching the same filters as `/api/jobs` |
| `/api/jobs/sources` | GET | List all job sources |
| `/api/companies/stats` | GET | Company-directory rollup (by category / priority) |

#### Applications

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/applications` | GET | List applications |
| `/api/applications/:jobId/applied` | POST | Mark job as manually applied |
| `/api/applications/:jobId/skip` | POST | Skip a job |
| `/api/applications/:jobId/status` | PATCH | Update application status |
| `/api/applications/:jobId/auto-fill` | POST | One-click Playwright auto-fill (stops before submit) |
| `/api/applications/:id/logs` | GET | Get application logs |
| `/api/applications/auto-apply/run` | POST | Run auto-apply batch |
| `/api/applications/auto-apply/status` | GET | Check auto-apply status |

#### Profile

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/profile` | GET | Get user profile |
| `/api/profile` | PUT | Update user profile |
| `/api/profile/resume` | POST | Upload resume (PDF/DOC/DOCX) |

#### Other

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/api` | GET | API info |

### Query Parameters (GET /api/jobs)

| Parameter | Description | Default |
|-----------|-------------|---------|
| search | Search in title and company | - |
| source | Filter by source name | all |
| status | Filter by application status | all |
| remote | Filter remote jobs (true/false) | false |
| country | Filter by country code (e.g. `IN`, `US`) | all |
| region | `india` keeps India-based + India-friendly remote jobs only | all |
| sort | `match` / `date` / `company` | match |
| hours | Time window in hours | 48 |
| minScore | Override `profile.minMatchScore`. Pass `0` to see everything. | **70** |
| allRoles | `1` includes roles outside the 18 target families (default off) | off |
| page | Page number | 1 |
| limit | Results per page (max 200) | 50 |

Each job also carries `match_badge` (Apply Now / High Priority / Good Match),
`role_family`, and `company_priority`.

Each job in the response carries `match_score`, `matched_keywords`, `missing_keywords`, `matched_deliverability`, `matched_infrastructure`, `missing_deliverability`, `missing_infrastructure`, `deliverability_score`, `infrastructure_score`, `company_category`, `match_reason`, `match_breakdown` (title / deliverability / infrastructure / experience / location), and an inferred `experience` label.

### Examples

```bash
# Get your shortlist (defaults: role-gated, 48h window, minScore=70, sort=match desc)
curl http://localhost:3000/api/jobs

# The day's apply queue — top 5–15 unapplied in-scope jobs
curl "http://localhost:3000/api/jobs/daily-queue?limit=15"

# Loosen the match threshold and include all roles
curl "http://localhost:3000/api/jobs?minScore=0&allRoles=1"

# India-only feed
curl "http://localhost:3000/api/jobs?region=india"

# Search by keyword
curl "http://localhost:3000/api/jobs?search=deliverability"

# Filter by source
curl "http://localhost:3000/api/jobs?source=CompanyPortals"

# Trigger fresh fetch
curl -X POST http://localhost:3000/api/jobs/fetch

# One-click auto-fill (opens Playwright window, stops before submit)
# Rejected if match < 80 or the company isn't in an email-infra category —
# add ?force=1 to override.
curl -X POST http://localhost:3000/api/applications/123/auto-fill

# Download Excel file
curl -o jobs.xlsx http://localhost:3000/api/jobs/excel
```

## Scheduled Tasks

| Schedule | Task |
|----------|------|
| Every 4h (6AM-10PM) | Fetch jobs from all sources |
| Hourly (:05) | Purge listings no source has returned for 30 days. Tracked applications are always kept |
| Midnight | Full refresh + purge |
| Weekdays 10:30 AM | Auto-apply batch (max 10), only when `AUTO_APPLY_ENABLED=true` |

## Project Structure

```
job-aggregator/
├── src/
│   ├── index.js                  # Express server
│   ├── db/
│   │   ├── index.js              # PostgreSQL connection & queries
│   │   └── schema.sql            # Schema (jobs.description, etc.)
│   ├── routes/
│   │   ├── jobs.js               # GET /api/jobs (filter → match → threshold → sort)
│   │   ├── applications.js       # incl. POST /:jobId/auto-fill
│   │   └── profile.js
│   ├── services/                 # Job fetchers (15 boards + companyPortals)
│   │   ├── remoteok.js           # disabled (stub)
│   │   ├── remotive.js, arbeitnow.js, jobicy.js, themuse.js,
│   │   ├── himalayas.js, weworkremotely.js, hasjob.js, startupjobs.js,
│   │   ├── hackernews.js, indeed.js, linkedin.js, naukri.js,
│   │   ├── internshala.js, unstop.js
│   │   └── companyPortals.js     # 5 ATSes, ETag cache, p-limit(4)
│   ├── auto-apply/
│   │   ├── engine.js             # Batch auto-apply orchestrator
│   │   ├── fillApplication.js    # One-click Auto-Fill orchestrator
│   │   ├── smart-filler.js       # Playwright locator strategies
│   │   ├── browser.js            # Persistent Chromium context
│   │   ├── form-filler.js        # Form field matcher (legacy)
│   │   ├── resume-uploader.js
│   │   ├── captcha-handler.js
│   │   └── strategies/           # Per-portal: base, internshala, naukri,
│   │                             #   linkedin, indeed, unstop, generic
│   ├── scheduler/index.js        # Cron jobs
│   ├── utils/
│   │   ├── matcher.js            # matchJob() — profile-driven scoring
│   │   ├── filter.js             # Role / experience / exclusion filter
│   │   ├── skillMatcher.js       # Weighted regex (legacy ranking)
│   │   ├── scoring.js            # DB score column
│   │   ├── locationUtils.js      # Country inference & India-friendly check
│   │   ├── dateFilter.js, excelExport.js, httpClient.js, logger.js
│   ├── config/
│   │   ├── profile.js            # Active-profile loader (non-PII)
│   │   ├── profiles/email-infrastructure.js  # weights, thresholds, dailyQueue
│   │   ├── roleFamilies.js       # 18 target role families (discovery scope)
│   │   ├── badges.js             # Apply Now / High Priority / Good Match
│   │   ├── keywords.js           # positive/negative keyword buckets
│   │   ├── portals.js            # Per-portal daily limits
│   │   └── companies.js          # verified base + directory merge + helpers
│   └── public/                   # Web dashboard (index, applications, profile)
├── scripts/
│   ├── autoDetect.js             # Probe 5 ATSes for a company name
│   ├── verify-companies.js       # Bulk auto-detect → markdown report
│   └── verified-companies.json   # Last verifier output
├── data/                         # Resume + persistent browser profile
├── output/                       # Generated Excel files
├── .env / .env.example
├── package.json
└── README.md
```

## Auto-Fill (recommended) vs Auto-Apply (batch)

There are two Playwright flows. **Auto-Fill is the safer one** and the one to start with.

### Auto-Fill — one-click, stops before submit

1. Install Playwright once: `npm install playwright && npx playwright install chromium`
2. Fill your profile at `/profile.html` (name, email, phone, LinkedIn, GitHub) and upload a resume.
3. In the dashboard, click **Auto-Fill** on any job (or `POST /api/applications/:jobId/auto-fill`).
4. A persistent Chromium window opens; fields fill in front of you; resume uploads via `setInputFiles`.
5. Review the form, click Submit manually, then click **Applied** in the dashboard.

Field strategies live in `src/auto-apply/smart-filler.js` (label → placeholder → role → name fallback). Checkbox/radio is intentionally skipped — those are usually consent/EEO and need a human read.

### Auto-Apply — batch, only ≥ `autoApplyMinScore` and in an email-infra category

**Off by default**, because it submits real applications nobody has reviewed. Set `AUTO_APPLY_ENABLED=true` to allow it. A job only counts as applied when the site shows a confirmation; otherwise it is marked failed for you to check.

`POST /api/applications/auto-apply/run` runs the per-portal strategies (Internshala, Naukri, Unstop, generic) against unapplied jobs that pass `filterJobs`, score ≥ `profile.autoApplyMinScore` (default 80), **and** belong to `profile.autoApplyCategories` (Email Service Provider / Marketing Automation / Cloud Email Platform / Infrastructure & Messaging / MarTech). CAPTCHAs are detected and the system pauses for manual solving.

**LinkedIn and Indeed strategies are disabled by default** due to high ban risk — flip them on in `src/config/portals.js` only if you accept that.

## Adding more companies

Don't hand-write entries in `src/config/companies.js` — use the verifier:

```bash
# 1. Drop new display names into CANDIDATES at the top of:
#    scripts/verify-companies.js
# 2. Run the auto-detector (probes Greenhouse/Lever/Ashby/SmartRecruiters/Workable):
node scripts/verify-companies.js

# 3. Copy the verified rows into src/config/companies.js
```

Or probe a single company by name:

```bash
node scripts/autoDetect.js "Razorpay" "Swiggy"
```

Indian giants like Razorpay, Swiggy, Zepto, Nykaa, Paytm, Flipkart, PhonePe self-host their careers pages or use Workday — they won't verify by name. Workday boards work when the careers URL is a `*.myworkdayjobs.com` address.

## License

MIT

# companies-outreach
