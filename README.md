# Command Center

A private daily dashboard that merges the Tech News Reader and the Job Aggregator into one app with four tabs.

| Tab | What it does |
| --- | --- |
| **Tech Radar** | Daily news in simple English across AI, dev tools, cybersecurity, marketing and SEO, Indian tech, and Hyderabad and Andhra Pradesh. Each story has up to 3 bullets and one interview talking point. A **Play 3-min audio briefing** button reads the top stories aloud with the browser's own voice. |
| **Opportunities** | Full-time, contract, part-time and freelance leads from job boards, company career pages and Reddit, each with a 0 to 100 fit score. **Draft pitch** opens a drawer with a 4-line note that names your most relevant project. Statuses: New, Saved, Applied, Follow-Up, Interview, Archived. Anything applied 3 or more days ago gets a **Follow Up Today** badge and a ready 2-line message. |
| **Mentor & Gym** | A two-way voice mentor that talks and listens in the browser, with four modes and a speaking clarity meter. Also two timed speaking drills a day, a 3-line accountability scorecard with a streak, a question bank for calls, and a 60-second debrief log. |
| **Portfolio & Roadmap** | Project walkthroughs: every module of QuoteRing, Mobius Mailer and the SEO Automation Platform explained in simple English (what it does, why it exists, how it works, a line to say in an interview), a six-step request flow per project, a Mark understood tick per module and a button that has the Voice Mentor quiz you on the project. A curriculum with three switchable mastery tracks: Forward Deployed AI Engineer, Email Infrastructure & KumoMTA (8 modules) and Technical SEO & AI Search (8 modules). The FDE track is a 16-week plan in five sections (foundations, technical skills, client-floor skills, a bonus SAP track and the 12 FDE principles) with a checkbox per topic and assignment, a study timer, a study-pace toggle, free official links and YouTube tutorial searches on every module, and buttons that start a Voice Mentor quiz on one module or principle. Also one-click cards for the QuoteRing, Mobius Mailer and SEO Automation Platform demos and repositories, a vault of career wins (problem, fix, impact), and the resume summary that pitches are written from. |

| **Job Finder** | The companion service in `services/job-finder` (the former Job Aggregator, moved here whole): a six-signal job search for email infrastructure and backend roles, 240+ companies polled through nine applicant-tracking systems, application lifecycle tracking, resume parsing and tailoring, browser auto-fill, Excel export, and the Outbound OS (company discovery, pitch drafts, a paced email scheduler, reply detection and a 30-day learning plan). |
| **LinkedIn notes** | A 280-character connection request for each recruiter or hiring manager, from any opportunity card or a standalone form, tracked as Draft, Sent, Accepted or Replied. |

Navigation is a sidebar on the left on desktop and a tab bar at the bottom on a phone. Three colour themes are in the sidebar: Morning Alabaster, Midnight Obsidian and Indigo Focus. The choice is remembered and applied before the page paints.

Also included: a weekly output scoreboard above the Opportunities and Mentor tabs, a **5-Min Anti-Scroll Challenge** button and an **Export** button in the header, an 8:00 AM push to Telegram, and a home-screen install for your phone.

Built with Next.js, TypeScript, Tailwind CSS, PostgreSQL and Prisma.

## Run it on your computer

You need Node.js 22.12 or newer and PostgreSQL.

1. Create a database: `createdb -U postgres tech_radar`. Or run `docker compose up -d` and use the URL inside `docker-compose.yml`.
2. Copy `.env.example` to `.env` and fill in the "Required" block.
3. Run:

```bash
npm install
npm run db:migrate   # creates and updates the tables
npm run dev          # http://localhost:3000
```

4. Sign in with `ADMIN_PASSWORD`.

To run the Job Finder as well, use `npm run dev:all` instead of `npm run dev`. It starts the Command Center on port 3000 and the Job Finder on port 3100, and Ctrl+C stops both. `npm run finder` starts only the Job Finder. The Job Finder keeps its own settings and database in `services/job-finder/.env`; on a new machine run `npm run finder:install` once.

**It works before any key is added.** On first load an empty database is filled with sample stories, sample leads and the roadmap, so every tab has content. Without `LLM_API_KEY`, summaries, fit scores and pitches use built-in keyword rules and templates. Press **Refresh now** to replace the samples with real stories and listings.

For daily updates on your own machine, keep `npm run worker` running. It syncs at 7:30 AM IST and sends the morning brief at 8:00 AM IST. `npm run sync` runs one sync and exits. `npm run brief` sends one brief, or prints it when Telegram is not set up.

## Deploy to production (Vercel + Neon or Supabase)

> **If your database password has characters such as `@` or `#`**, skip `DATABASE_URL` and `DIRECT_URL` and set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` and `DB_NAME` instead. The password is then used exactly as typed. `.env.example` shows the values for Supabase.

1. **Create the database.** Start a free PostgreSQL project and copy two connection strings.

   | | `DATABASE_URL` (app) | `DIRECT_URL` (migrations) |
   | --- | --- | --- |
   | [Neon](https://neon.tech) | Pooled string (host contains `-pooler`) | Same string with pooling turned off |
   | [Supabase](https://supabase.com) | Transaction pooler, port 6543 | Session pooler, port 5432 |

2. **Create the secrets.** Run this once each for `SESSION_SECRET` and `CRON_SECRET`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. **Push this folder to a private GitHub repository** and import it into Vercel. `.gitignore` already keeps `.env` out. Vercel detects Next.js, so leave the build settings alone.
4. **Add the environment variables** from `.env.example` under Settings > Environment Variables, for Production. Only the "Required" block is needed.
5. **Deploy.** The build runs `prisma migrate deploy`, so tables are created and updated for you. Starter content is added on the first page load.
6. **Check it.** Sign in and press **Refresh now**. Then test both daily jobs:

   ```bash
   curl -H "Authorization: Bearer <CRON_SECRET>" https://YOUR-APP.vercel.app/api/cron/daily-sync
   curl -H "Authorization: Bearer <CRON_SECRET>" "https://YOUR-APP.vercel.app/api/cron/morning-brief?dry=1"
   ```

`vercel.json` schedules the sync at 02:00 UTC (7:30 AM IST) and the morning brief at 02:30 UTC (8:00 AM IST). On Vercel's free plan a job can start at any point within its hour. Changing an environment variable needs a redeploy.

**Supabase certificate error?** Add `?uselibpqcompat=true&sslmode=require` to `DATABASE_URL`.

**Hosting it yourself?** Run `npm ci && npm run db:migrate && npm run build && npm start` behind HTTPS, and keep `npm run worker` running. Your proxy must overwrite the `X-Forwarded-For` header, because the login limit counts attempts per IP address. It must also pass the public host name on as `Host` or `X-Forwarded-Host`. A `Dockerfile` is included (multi-stage, runs as a non-root user), but it has not been built yet: try `docker build -t command-center .` before you rely on it.

## Health checks, logs and safety limits

- `GET /api/health` answers when the process is up. `GET /api/readyz` answers 200 when the database is reachable and 503 when it is not. Both are public and reveal nothing else.
- Every response has an `X-Request-Id` header, and the same id is in the error log line for that request.
- `npm run test:smoke` runs read-only checks against `http://localhost:3000`, or against `SMOKE_URL` if you set it. It only sends GET requests plus one deliberately blocked POST, so it is safe to point at production.
- A sync or morning brief can never run twice at once, even with several containers or with Vercel Cron and the worker both active. The morning brief sends once per day; add `?force=1` to send it again.
- After each sync, listings still marked New and stories you did not save are deleted once they are `RETENTION_DAYS` old (default 180). Anything you acted on is kept. Set it to `0` to never delete.
- Request bodies over 512 KB are refused, and a browser request from another website that tries to change data gets 403.
- The full review is in `docs/audit/20-POINT-PRODUCTION-AUDIT.md`.

## The voice mentor

Open the **Mentor & Gym** tab, pick a mode and press **Start talking**. The mentor speaks its reply; you answer out loud or type.

| Mode | What happens |
| --- | --- |
| **Daily check-in** | Asks whether you read today's news, applied to jobs and have follow-ups pending, and reacts to your real numbers. It then asks for your #1 priority, one fast decision and one promise kept, and saves each to today's scorecard. |
| **Mock interviewer** | One question at a time from your resume summary and three projects. After each answer: a score from 1 to 10, what worked, what to fix, and an upgraded answer to repeat out loud. |
| **Roleplay simulator** | Four scenes: HR exit and salary negotiation, a tough tech lead architecture grill, a contractor sales discovery call, and a 60-second decision helper that makes you choose Option A or Option B and saves the choice. |
| **Telugu to English coach** | Speak Telugu or rough English. You get natural English back, with a short explanation in Telugu. |

- **Clarity meter.** Every spoken answer shows your words per minute and highlights filler words (um, like, actually, basically, you know). It is measured in the browser from the transcript.
- **Controls.** Choose English or Telugu for listening, turn spoken replies on or off, switch the voice between 1.0x and 0.85x, stop the voice at any time, and turn on hands-free so it listens again after each reply.
- **5-Min Anti-Scroll Challenge.** The header button starts a 5-minute hands-free mock interview straight away.
- **What it knows.** Before each reply the server reads today's numbers (stories read and unread, applications today and this week, follow-ups due, your scorecard) plus your saved resume summary and the three projects.
- **Privacy.** Listening and speaking are done by your browser. This app sends only the transcript text to its own server. Note that Chrome's speech recognition itself uses Google's servers.
- **Without an AI key** a built-in scripted mentor answers, so every mode still works: it uses your real numbers, asks from the question bank and scores answers with simple rules. Telugu translation needs `LLM_API_KEY`.
- **Browser support.** Listening works in Chrome and Edge (desktop and Android) and in Safari. Firefox has no speech recognition, so you type there. Telugu speech output needs a Telugu voice installed on the device; without one the Telugu line is shown but not read aloud.
- The endpoint is `POST /api/mentor/chat` with `{mode, preset, language, messages, spokenSeconds}`.

## Install it on your phone

The app has a web manifest and icons, so it installs like an app:

- **Android (Chrome):** open the site, sign in, then menu > **Add to Home screen** (or **Install app**).
- **iPhone (Safari):** open the site, then Share > **Add to Home Screen**.

Long-pressing the installed icon on Android offers shortcuts to the 5-minute challenge, the mentor and Opportunities. The app needs a connection: there is no offline mode. The site must be served over HTTPS for the install option and the microphone to appear, which Vercel does for you. To change the icon, edit `scripts/make-icons.mjs` and run `node scripts/make-icons.mjs`.

## The Job Finder service

`services/job-finder` is the former Job Aggregator, moved into this project unchanged so that no feature was lost. It stays a separate program because sending paced email, watching an inbox and filling application forms in a browser need a computer that stays on, which Vercel does not provide.

- **How the two connect.** The **Job Finder** page shows whether the service is running, today's apply queue with a **Track in Opportunities** button, and a link to every screen of the service. The daily sync also pulls the queue into Opportunities, so those jobs get pitches, LinkedIn notes and follow-up reminders.
- **When it is off** (for example on Vercel), the page says so and everything else works.
- **Settings.** `JOB_FINDER_URL` (default `http://127.0.0.1:3100`), `JOB_FINDER_PUBLIC_URL` and `JOB_FINDER_PASSWORD`. The service's own README and `.env.example` are in its folder.
- **Private data** stays out of git: its `.env`, database files, resume, browser profile and backups are ignored. Its original git history is kept in `services/job-finder/.git-original`.
- **Tests:** `npm run finder:test`.

## LinkedIn notes

On any opportunity card, **Draft LinkedIn note** finds people at the company, asks for the person's first name and writes a note of at most 280 characters (LinkedIn allows 300). **New LinkedIn connection** on the LinkedIn notes page does the same for someone you found yourself. The note mentions only your real background (FDE-style integrations, AI agents, KumoMTA email infrastructure), leading with whichever fits the role. Each request is tracked as Draft, Sent, Accepted or Replied. Without `LLM_API_KEY` a built-in template writes the note.

## Job & Retainer Copilot (n8n outreach)

The **Job & Retainer Copilot** tab runs a small, safe outreach routine for remote startups and boutique agencies in the US, UK and EU: full-time roles, part-time retainers and white-label agency work. n8n collects 20 companies a day and sends each approved email in the company's own morning (9:00 to 11:30 local), with two follow-ups that stop the moment someone replies. You approve every pitch, and LinkedIn is always done by hand from a 20-a-day list.

Each company card shows a **fit score** (0 to 100, green from 75, amber from 50) with one sentence on the biggest match and any mismatch, and the best fits are listed first. **Tailor resume** on a card opens a one-page resume for that role, built only from the master profile you keep on the Portfolio tab: lines are reordered and the listing's keywords are put in bold, and nothing is ever added. Print it or save it as a PDF. The Portfolio tab takes `?focus=fde`, `ai`, `fullstack`, `seo` or `email` to put the matching headline and projects first. Set `PORTFOLIO_PUBLIC_URL` and each first email ends with a link to the matching view (see `.env.example`).

Every email opens with the person's first name, is 40 to 65 words of plain English, and is signed off by name, so it reads like one person wrote it. There are three pitches: a hiring startup, a real DMARC or SPF finding from a quick DNS check, and overflow work for agencies and SEO or AI-search companies. Setup, the Gmail App Password steps and the API are in [docs/N8N_JOB_AUTOMATION_SETUP.md](docs/N8N_JOB_AUTOMATION_SETUP.md). The importable workflows are in [n8n-workflows/](n8n-workflows/).

## The 8:00 AM morning push

`GET /api/cron/morning-brief` builds one plain-text message: the 5 highest-scoring new opportunities, 5 news lines, 1 speaking prompt, and any follow-ups that are due.

- **Telegram:** create a bot with [@BotFather](https://t.me/BotFather), then set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. If you already use the capture bot below, `TELEGRAM_ALLOWED_CHAT_ID` is used as the chat.
- **Email or anything else:** set `BRIEF_WEBHOOK_URL`. The brief is posted there as JSON `{"subject","text"}`, which a Zapier, Make or n8n hook can turn into an email.
- Both are optional. With neither set the route still answers and returns the text, so you can test it first with `?dry=1`.

## Follow-ups and the weekly scoreboard

- Marking a listing **Applied** (or **Pitch sent** for a freelance lead) starts a 3-day clock. After that it shows **Follow Up Today**, with a 2-line message to copy. Pressing "I sent it" moves it to **Follow-Up**.
- **Add a lead** saves work the feeds cannot see: a referral, a LinkedIn post, a client message.
- The scoreboard counts this week, Monday to Sunday in India time: jobs applied, client pitches sent (freelance leads marked applied), live calls (debriefs you logged) and days with a finished speaking drill.

## Export your data

The **Export** button in the header downloads a backup. The same files are at:

- `/api/export`: one JSON file with tracked opportunities, the accountability log, interview debriefs, career wins, practice sessions, the extra-reading steps, curriculum progress (ticked items, study sessions, pace), saved notes, your resume summary and project links.
- `/api/export?format=csv&table=<name>`: one table as CSV. Names: `opportunities`, `linkedin`, `accountability`, `debriefs`, `wins`, `practice`, `roadmap`, `notes`.
- Add `&all=1` to include listings you have not acted on.

## Connect your phone

**Telegram capture**

1. Set `TELEGRAM_BOT_SECRET` to a random value (letters, numbers, `_` and `-` only) and deploy.
2. Register the webhook:

```bash
curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -d "url=https://YOUR-APP.vercel.app/api/webhooks/telegram" \
  -d "secret_token=<TELEGRAM_BOT_SECRET>"
```

3. Message the bot. It replies with your chat id. Set that as `TELEGRAM_ALLOWED_CHAT_ID` and redeploy.
4. Forward any link or text. It is filed under Tech Radar, Opportunities or the roadmap. Text without a link that is not a job or lesson goes to Saved notes, which open from the Tech Radar tab.

**iPhone Shortcut, Tasker or any script**

```bash
curl -X POST https://YOUR-APP.vercel.app/api/ingest/note \
  -H "Authorization: Bearer <INGEST_TOKEN>" -H "Content-Type: application/json" \
  -d '{"content":"Text to save","url":"https://example.com"}'
```

## How the code is organised

```
src/app/                   pages and API routes only; no logic lives here
services/job-finder/       the Job Finder companion service (Express, its own database)
src/integrations/          everything that talks to the outside: AI client, HTTP client, news feeds,
                           job boards, company career pages, the Job Finder, Telegram and webhook
src/modules/news/          choosing and summarising stories, talking points, audio player, saved notes
src/modules/opportunities/ fit scoring, pitches, follow-up rules
src/modules/linkedin/      connection note generator and tracking
src/modules/finder/        the Job Finder page
src/modules/mentor/        voice mentor: modes, live context, AI and scripted replies, clarity meter
src/modules/growth/        drills, scorecard, debriefs, question bank, FDE curriculum, weekly scoreboard
src/modules/portfolio/     project facts, links, career wins, resume summary
src/modules/shared/        database, sign-in, logging, sync, morning brief, export, UI parts
```

Logs are one JSON object per line (`{"time","level","event",...}`), which Vercel can filter by field. Set `LOG_LEVEL` to `debug`, `info`, `warn` or `error`.

## Make it yours

- `src/modules/shared/profile.ts`: your stack and its scoring weights. The resume summary itself is edited on the Portfolio tab.
- `src/modules/portfolio/projectModules.ts` and `walkthroughs/`: the module-by-module walkthrough of each project. The text was written from each repository on 28 Dec 2026; edit it there when the code changes.
- `src/modules/portfolio/projects.ts`: the facts each pitch may state about a project. Demo and repository links are edited on the Portfolio tab.
- `src/integrations/newsFeeds.ts`: news sources. `src/modules/news/ingestor.ts`: the number of stories per topic.
- `src/integrations/jobFeeds.ts` and `companyBoards.ts`: job boards and company career pages.
- `src/integrations/target-startups.ts`: the directory of 60 target companies in three tracks (FDE / AI, Email / KumoMTA, SEO / Growth), shown on the Opportunities tab under Target companies. Each one is pitched with the project of its track. `contactEmail` stays `null` until you confirm an address on the company site.
- `src/modules/mentor/modes.ts` and `chat.ts`: the mentor's modes, roleplay scenes and instructions.
- `src/modules/growth/prompts.ts`, `questions.ts` and `roadmap.ts`: drills, call questions and the starter extra-reading steps.
- `src/modules/growth/curriculumTracks.ts`: the email infrastructure and technical SEO tracks.
- `src/modules/growth/curriculumNotes.ts`: the simple-English notes, key rules, examples and interview answers shown inside every module card, keyed by module id. A module without an entry here fails the tests.
- `src/modules/growth/curriculum.ts`: the FDE curriculum: sections, modules, topics, assignments, links, hours and the 12 principles. Add new topics at the end of a module's list so existing ticks keep their place.

## Where the data comes from

- Anthropic has no RSS feed and Search Engine Land blocks automated readers, so both come through Google News.
- Cybersecurity comes from The Hacker News, BleepingComputer and Krebs on Security. Indian tech comes from Inc42, YourStory and a Google News search.
- GitHub has no trending API. The app uses GitHub's search API for the most-starred repositories created in the last week.
- Jobs come from Remote OK, We Work Remotely, Remotive, Jobicy, Jobspresso, Himalayas (roles open to India), Arbeitnow, Hacker News "Who is hiring" and Y Combinator startup posts.
- Company career pages are read from Greenhouse, Lever and Ashby for a short list of email and marketing-automation companies.
- Reddit (`r/forhire`, `r/freelance_forhire`, `r/hiring`) refuses anonymous requests. Create a "script" app at [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps) and set the two `REDDIT_` values. Without them it is skipped.
- Every run is recorded in `CronRunLog`. If one source fails, the others continue and the Tech Radar page lists the problem.

## What came from the old Job Aggregator

This app replaces the news reader in this folder and takes over the job-finding part of the separate `job-aggregator` project: its email-infrastructure focus (KumoMTA, PowerMTA, SES, deliverability), the Arbeitnow source, and company career pages. That project's outbound email scheduler, inbox watcher, resume tailoring and browser auto-fill were not moved. They send real email and submit real applications, and still run from their own folder.

## Commands

`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:smoke`, `npm run build`, `npm run db:studio`
