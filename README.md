# Tech Radar Hub

A private daily dashboard with four tabs:

- **Radar:** tech, AI, marketing and Hyderabad/AP/India news in simple English, an audio briefing, and one-click LinkedIn and outreach drafts.
- **Opportunities:** jobs and freelance work scored against your profile, with small startups boosted, a status tracker and pitch drafts.
- **Learning:** four ready-made tracks, a 45-minute daily focus timer, a streak, and notes on every item.
- **Briefings:** paste or send in AI summaries, links and ideas.

Built with Next.js, TypeScript, Tailwind CSS, PostgreSQL and Prisma.

## Run it on your computer

You need Node.js 22.12 or newer and PostgreSQL.

1. Create a database: `createdb -U postgres tech_radar`. Or run `docker compose up -d` and use the URL inside `docker-compose.yml`.
2. Copy `.env.example` to `.env` and fill in the "Required" values.
3. Run:

```bash
npm install
npm run db:setup   # creates tables and adds starter content
npm run dev        # http://localhost:3000
```

4. Sign in with `ADMIN_PASSWORD`, then press **Refresh now**.

For daily updates on your own machine, keep `npm run worker` running. It syncs at 7:30 AM IST. `npm run sync` runs one sync and exits.

## Deploy to production (Vercel + Neon or Supabase)

1. **Create the database.** Start a free PostgreSQL project and copy two connection strings.

   | | `DATABASE_URL` (app) | `DIRECT_URL` (migrations) |
   | --- | --- | --- |
   | [Neon](https://neon.tech) | Pooled string (host contains `-pooler`) | Same string with pooling turned off |
   | [Supabase](https://supabase.com) | Transaction pooler, port 6543 | Session pooler, port 5432 |

2. **Create the secrets.** Run this once each for `SESSION_SECRET`, `CRON_SECRET` and, if you use it, `INGEST_TOKEN`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. **Push this folder to a private GitHub repository** and import it into Vercel. `.gitignore` already keeps `.env` out. Vercel detects Next.js, so leave the build settings alone.
4. **Add the environment variables** from the checklist below under Settings > Environment Variables, for Production.
5. **Deploy.** The build runs `prisma migrate deploy`, so tables are created and updated for you.
6. **Add the starter content once** from your computer: put the two production database values in `.env`, run `npm run db:seed`, then put your local values back.
7. **Check it.** Sign in and press **Refresh now**. Then test the daily job:

   ```bash
   curl -H "Authorization: Bearer <CRON_SECRET>" https://YOUR-APP.vercel.app/api/cron/daily-sync
   ```

`vercel.json` schedules the sync at 02:00 UTC, which is 7:30 AM IST. On Vercel's free plan it can start at any point within that hour. Changing an environment variable needs a redeploy.

**Supabase certificate error?** Add `?uselibpqcompat=true&sslmode=require` to `DATABASE_URL`.

**Hosting it yourself?** Run `npm ci && npm run db:migrate && npm run build && npm start` behind HTTPS, and keep `npm run worker` running for the daily sync. Your proxy must overwrite the `X-Forwarded-For` header, because the login limit counts attempts per IP address.

## Environment variable checklist

Required:

- [ ] `DATABASE_URL`: PostgreSQL connection for the app (pooled)
- [ ] `DIRECT_URL`: direct connection for migrations. Leave empty for a local database
- [ ] `ADMIN_PASSWORD`: sign-in password. Use a long one on a public site. 8 wrong tries lock an IP address for 15 minutes
- [ ] `SESSION_SECRET`: signs the login cookie
- [ ] `CRON_SECRET`: protects `/api/cron/daily-sync`

Recommended:

- [ ] `LLM_API_KEY`: turns on AI summaries, scoring and drafts
- [ ] `LLM_BASE_URL`: any OpenAI-compatible endpoint. Empty means OpenAI
- [ ] `LLM_MODEL`: defaults to `gpt-4o-mini`

Optional:

- [ ] `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`: adds [Hiring] posts from r/forhire and r/freelance_forhire
- [ ] `INGEST_TOKEN`: bearer token for `/api/ingest/note`
- [ ] `TELEGRAM_BOT_SECRET`: verifies that calls come from your bot
- [ ] `TELEGRAM_ALLOWED_CHAT_ID`: only this chat can save items

Without an LLM key the app picks the clearest sentences from each article, chooses a tip that fits the topic, and uses keyword scoring and template drafts. After you add a key, the next sync upgrades recent items.

## Connect your phone

**Telegram**

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Set `TELEGRAM_BOT_SECRET` to a random value (letters, numbers, `_` and `-` only) and deploy.
3. Register the webhook:

```bash
curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -d "url=https://YOUR-APP.vercel.app/api/webhooks/telegram" \
  -d "secret_token=<TELEGRAM_BOT_SECRET>"
```

4. Message the bot. It replies with your chat id. Set that as `TELEGRAM_ALLOWED_CHAT_ID` and redeploy.
5. Forward any link or text. It is filed under Radar, Opportunities or Learning. Text without a link that is not a job or lesson goes to Briefings.

**iPhone Shortcut, Tasker or any script**

```bash
curl -X POST https://YOUR-APP.vercel.app/api/ingest/note \
  -H "Authorization: Bearer <INGEST_TOKEN>" -H "Content-Type: application/json" \
  -d '{"content":"Text to save","url":"https://example.com"}'
```

## Make it yours

- `src/lib/profile.ts`: your skills and preferences, used for scoring, tips and pitches.
- `src/lib/ingestors/newsIngestor.ts`: news sources and the number of stories per topic.
- `src/lib/ingestors/jobsIngestor.ts`: job sources and limits.

## Where the data comes from

- Anthropic has no RSS feed and Search Engine Land blocks automated readers, so both come through Google News.
- GitHub has no trending API. The app uses GitHub's search API for the most-starred repositories created in the last week.
- Wellfound has no public feed. Y Combinator startup jobs, taken from Hacker News, fill that place.
- Freelance, contract and part-time roles come from Himalayas (filtered to roles open to India), Jobicy, Remotive, Jobspresso and We Work Remotely. Each sync keeps places for these types so full-time roles cannot crowd them out.
- Reddit refuses anonymous requests, including its `.json` pages. Create a "script" app at [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps) and set the two `REDDIT_` values to include it. Without them it is skipped.
- Every run is recorded in `CronRunLog`. If one source fails, the others continue and the Radar page lists the problem.

## Commands

`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run db:studio`
