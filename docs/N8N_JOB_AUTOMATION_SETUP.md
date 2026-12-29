# Global Job & Retainer Copilot: n8n setup

This guide connects n8n to the **Job & Retainer Copilot** tab. When it is done, each day runs like this:

| Time (IST) | What happens | Who does it |
| --- | --- | --- |
| 7:30 AM | Up to 20 new companies are collected and each site gets a quick DNS and homepage check | n8n workflow 01 + the app |
| 7:45 AM onwards | A founder, CTO or agency owner is found for each company, and the app writes the pitch, two follow-ups and a LinkedIn note | n8n workflow 02 + the app |
| When you have 5 minutes | You read the drafts and press **Approve all ready drafts** | You |
| 1:30 PM to 10:00 PM | Each email goes out in the company's own morning: 9:00 to 11:30 in Berlin, London or New York | n8n workflow 03 |
| Any time | You work through the LinkedIn list of 20: copy the note, open the profile, send, mark done | You |
| Always | A reply stops that company's follow-ups at once | n8n workflow 04 |

Nothing heavy runs on your laptop. The app only makes DNS lookups and one small page request per company; there is no headless browser anywhere, and n8n is the only extra process.

## What is safe by design

- **20 new companies a day.** The app refuses to hand n8n more, whatever the workflow asks for. Follow-ups are capped too, at 60 emails a day in total.
- **3 to 8 minutes between emails**, only on weekdays, only in the target's local morning. An email that misses its window moves to the next morning. It is never sent late.
- **Every pitch needs your approval.** Nothing is sent from a draft.
- **A company is contacted once, ever.** The company's domain is the key, so `https://www.acme.com/careers` and `acme.com` are the same company.
- **LinkedIn is never automated.** The app gives you the note and the link. You click. That is what keeps the account from being banned.
- **US-only and W2 listings are dropped** when they arrive, so you do not pitch roles you cannot take.

## 1. Set the secret in the app

Add these to `.env` in the project folder, then restart the app.

```bash
# Make a secret:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```ini
N8N_API_KEY="the secret you just made"
N8N_WEBHOOK_BASE_URL="http://localhost:5678"
# Optional, see section 7:
GOOGLE_SHEET_SYNC_WEBHOOK_URL=""
```

The database tables are created by the normal migration step: `npm run db:migrate`. It is safe to run more than once.

## 2. Start n8n

```bash
npx n8n
```

The first start downloads n8n and takes a few minutes. Then open <http://localhost:5678> and create the local owner account. Leave this terminal open while you want emails to go out; n8n must be running during the send windows (about 1:30 PM to 10:00 PM IST).

If the app and n8n run on different machines, use the app's real address instead of `http://localhost:3000` in every **Config** node below.

## 3. Create a Gmail App Password

An App Password lets n8n send and read mail without knowing your real Google password. You can delete it at any time.

1. Go to <https://myaccount.google.com/security> and turn on **2-Step Verification** if it is off. App Passwords do not exist without it.
2. Go to <https://myaccount.google.com/apppasswords>.
3. Type a name such as `n8n outreach` and press **Create**.
4. Google shows a 16-character password once. Copy it now. Spaces do not matter.

Use a mailbox you are happy to send job pitches from. A Google Workspace address on your own domain reaches inboxes better than a brand-new `@gmail.com` account. If the account is new, approve only 5 to 10 a day for the first two weeks.

## 4. Create three credentials in n8n

In n8n, open **Credentials** and press **Add credential** three times.

**A. Header Auth** (how n8n proves itself to the app)

| Field | Value |
| --- | --- |
| Credential name | `Command Center n8n secret` |
| Name | `X-N8N-SECRET` |
| Value | the same secret as `N8N_API_KEY` in `.env` |

**B. SMTP** (sending)

| Field | Value |
| --- | --- |
| Credential name | `Gmail SMTP` |
| User | your full Gmail address |
| Password | the 16-character App Password |
| Host | `smtp.gmail.com` |
| Port | `465` |
| SSL/TLS | on |

**C. IMAP** (reading replies)

| Field | Value |
| --- | --- |
| Credential name | `Gmail IMAP` |
| User | your full Gmail address |
| Password | the same App Password |
| Host | `imap.gmail.com` |
| Port | `993` |
| SSL/TLS | on |

## 5. Import the four workflows

The files are in `n8n-workflows/`. For each one: **Workflows → Add workflow → ⋯ menu → Import from file**.

After importing, nodes that need a credential show a warning. Open each one and pick the credential from the list. Then edit the **Config** node. Every workflow has a yellow note that repeats these steps.

| File | Pick credentials on | Set in Config |
| --- | --- | --- |
| `01-daily-startup-and-agency-collector.json` | **Run now (from the app)**, **Send to app**: Header Auth | `appUrl` |
| `02-founder-enrichment-and-human-pitch.json` | **Find founders free (app)**, **Companies waiting**, **Save contact and write pitch**: Header Auth | `appUrl`, and `hunterApiKey` only if you want the paid fallback |
| `03-timezone-smart-sender-and-followups.json` | **Due emails**, **Report to app**: Header Auth. **Send with Gmail**: SMTP | `appUrl`, `fromEmail` |
| `04-gmail-reply-detector.json` | **New mail in Gmail (IMAP)**: IMAP. **Tell the app**: Header Auth | `appUrl`, `myEmail` |

Switch each workflow to **Active** when you are ready. Start with 01 and 02, look at the drafts, and only then activate 03.

### Where the companies come from (workflow 01)

- **YC startups that are hiring and remote-friendly.** Read from a free public list. It needs no key. The list names the company, not one role, so these pitches open with "saw you're hiring at …".
- **Career boards you choose.** In the **Your lists** node, add Greenhouse or Lever boards. The workflow picks the longest-open matching role (Forward Deployed, AI Automation, Full-Stack, Growth/SEO). A role open 30 days or more gets the part-time retainer pitch.
- **Agencies you choose.** Add boutique SEO, email and dev agencies to the same node. They get the white-label overflow pitch. Up to 6 a day are sent in, so startups still fill most of the 20.
- **Leads you found yourself.** Wellfound and X/Twitter have no free API, and scraping them from your laptop would break the "nothing heavy" rule. Paste those leads into `manualLeads` with `source: "wellfound"` or `"x_twitter_signal"`. They go to the front of the day's queue.

### Finding the founder (workflow 02)

Workflow 02 needs no paid lookup. Its first step, **Find founders free (app)**, asks the app to do three things for each waiting company, using plain page requests and no browser:

1. **Read the YC page.** For a company that came from the YC list, the app reads `ycombinator.com/companies/<name>` and takes the active founders, their titles, and their LinkedIn and X links. The CTO or technical co-founder is picked first, then any other founder. It also reads the open jobs: an engineering role that is not US-only is named in the pitch, and a US-only one never is.
2. **Look for a real address on the company website.** Up to four pages, five seconds each, stopping at the first one that shows an address: the homepage, the careers or jobs page, the about or team page, then the contact page. Only addresses at the company's own domain are kept, including ones written as `jobs [at] acme [dot] com`. The address used is, in order: the founder's own, a hiring or founders inbox (`founders@`, `careers@`, `jobs@`, `hiring@`, `talent@`, `engineering@`), then a general one (`hello@`, `hi@`, `team@`, `info@`). `sales@`, `support@` and `press@` are never written to, and `noreply@`, `privacy@`, `legal@` and `abuse@` are ignored. The other addresses found are listed in the company's notes.

3. **When the website prints no address, look in two more public places.** First the public email on the company's GitHub profile, when the YC page or the website links to one: only the address the profile itself shows is read (never commit history), and only if it is at the company's own domain. Then a web search for `"@domain"`: only shared inboxes such as `hello@` or `careers@` are taken, results from contact-database sites are skipped because they print predicted addresses, and the address is saved as `unverified` with the page it was found on in the notes. Open that page before you approve. The search site blocks automated questions after about a dozen, so expect this source to find little; when it is blocked the app leaves it alone for half an hour.

The **Look again for real emails** button on the Ready tab runs these checks for contacts that were saved for LinkedIn only.

**No address is ever guessed.** The app does not build `first@domain` from a name, because a wrong guess bounces and bounces hurt how Gmail treats your account. When the website prints no address, the founder is saved with their name, role and LinkedIn link and no email. They show up in the LinkedIn queue straight away, and **Approve & schedule** stays off for that company until you add a real address.

An address taken from the website or the company's GitHub profile is stored as `verified`. That means the company itself prints it; the mailbox is not tested.

**LinkedIn notes.** Each person in the LinkedIn queue has a connection note of at most 220 characters with no job pitch: it only aims to earn the connection. **Copy note & open LinkedIn** copies the note first and then opens the profile; **Open profile** and the person's name are plain links, in case your browser blocks the new tab. **Rewrite LinkedIn notes** updates every note that has not been sent yet to the current wording.

The **Auto-enrich waiting companies** button under **Waiting for a contact** on the Ready tab runs the same two steps on demand.

**Hunter.io is now optional.** Paste a key into `hunterApiKey` and Hunter Domain Search is asked only about the companies the free steps found nobody for. Leave it empty and no credits are used.

A company nobody was found for stays under **Waiting for a contact**. There you can add the person by hand: name, role, work email, LinkedIn link. The drafts are written the moment you save.

The pitch itself is written by the app, not by n8n, so the rules live in one place (`src/modules/outreach/copy.ts`). With `LLM_API_KEY` set the AI writes it; without a key a built-in template does. Every email has the same shape, so it reads like one person wrote it: `Hi <first name>,` (or `Hi <company> team,` when the address is a shared inbox such as `careers@` or `hello@`, even if the founder's name is known), 40 to 65 words in short paragraphs, then `Best,` and your name. To change the name, edit `SENDER_NAME` in `src/modules/outreach/constants.ts`.

There are three pitches, picked for each company:

| Pitch | Who gets it | What it says |
| --- | --- | --- |
| Hiring startup | A startup with an open role, or one that is hiring | The role, your backend API, webhook and AI automation work, your overlap hours, and a 10-minute conversation or a paid 1-week trial. A role open 30 days or more also gets the part-time offer. |
| Email finding | A startup whose domain has a DMARC or SPF problem | The finding, stated exactly: for example "DMARC policy is set to p=none. That is monitoring mode". Then your email infrastructure work and a 10-minute chat. |
| Overflow work | An agency, or a company that sells SEO or AI-search products | SEO automation, AI visibility tracking and backend workflow work, offered white-label or as a 15 to 20 hour a week retainer. |

The overlap hours and currency follow the company's region: EST and USD for the US, GMT and GBP for the UK, CET and EUR for the EU.

A draft is thrown away, and you cannot save an edit, if it has no greeting or sign-off, fewer than 40 or more than 65 words between them, a sentence over 22 words, a phrase such as "delve", "leverage", "thrilled to apply" or "I hope this finds you well", or a claim that fake or spam email "gets through". A DNS record shows a setting, not what was delivered.

### Working the Ready tab by hand

- **Filters.** Track, country or region, company size and a search box (company, role, person or email) sit above the cards. They apply to every tab.
- **Add an email.** A card with a founder but no address shows an email box and **Save**. If the scraper saw an address on the company's website, such as `support@`, a **Use support@…** button adds it in one click. Saving writes the drafts again, so the greeting matches the inbox.
- **Send it yourself.** Under **Approve & schedule**: **Copy pitch**, **Open in Gmail** (a compose window with the address, subject and text filled in) and **Open in mail app**. After you send one this way, press **I sent it by hand**. The company then moves on like any other sent email and the scheduler cannot send it a second time. Its two follow-ups stay as drafts and are not sent automatically.
- **Import a CSV.** **Import CSV (Apollo / Wellfound / YC)** reads a file with a company name column and a website column, plus name, title, email and LinkedIn columns when they are there. It keeps one contact per company, reads the first 200 rows, skips companies already in the pipeline, and leaves out any address the file marks as guessed, extrapolated, catch-all or unverified. The person and their LinkedIn link are still imported.

### Moving from Career OS (the older app on port 3100)

Career OS is the service in `services/job-finder`. Its saved companies are moved here with one command:

```bash
npm run import:career-os              # shows what would be imported, changes nothing
npm run import:career-os -- --apply   # imports
```

It is safe to run again: a company whose domain is already here is skipped. Real addresses read from a company's website are kept. Guessed addresses are never carried over, though the founder's name and LinkedIn link are. A LinkedIn request already sent from Career OS is recorded as sent. Companies with no usable contact arrive under **Waiting for a contact**, where **Auto-enrich waiting companies** can look up the YC ones. Career OS itself is only read, never changed.

## 6. Test it once, end to end

1. In the app, open **Job & Retainer Copilot** and press **Run collector now**. In n8n, workflow 01 shows a new execution. In a minute the first bar moves.
2. Add a contact by hand for one company, using **your own second email address** as the work email.
3. Press **Approve & schedule**. The card moves to **Scheduled & follow-ups** and shows the send time.
4. Outside the morning window nothing will send. To test now, run workflow 03 by hand at a time inside the window, or wait for the next one.
5. Reply to the email from your second address. Within a minute the company moves to **Replies & interviews** and both follow-ups show `cancelled`.

A quick check that the secret works:

```bash
curl -H "X-N8N-SECRET: your secret" "http://localhost:3000/api/jobs/n8n/due-sends"
```

`{"messages":[],…}` means it works. `{"error":"Unauthorized"}` means the secret differs from `.env`.

## 7. Google Sheet mirror (optional)

Set `GOOGLE_SHEET_SYNC_WEBHOOK_URL` and every change is also sent there as JSON: `{"event": "email_sent", "rows": [{…company, "contact": {…}}]}`. The database stays the source of truth; if the sheet is down, nothing is lost.

A small Google Apps Script is enough. In a new Sheet: **Extensions → Apps Script**, paste this, then **Deploy → New deployment → Web app → Anyone with the link**, and use the web app URL.

```js
function doPost(e) {
  const { event, rows } = JSON.parse(e.postData.contents);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const ids = sheet.getRange("A:A").getValues().map((r) => r[0]);
  rows.forEach((c) => {
    const line = [c.id, c.companyName, c.websiteUrl, c.targetTrack, c.region, c.roleTitle, c.status, c.progressPercent,
      c.contact ? c.contact.fullName : "", c.contact ? c.contact.workEmail : "", c.contact ? c.contact.linkedinStatus : "",
      c.initialSentAt, c.repliedAt, event, new Date()];
    const at = ids.indexOf(c.id);
    if (at >= 0) sheet.getRange(at + 1, 1, 1, line.length).setValues([line]);
    else sheet.appendRow(line);
  });
  return ContentService.createTextOutput("ok");
}
```

## API reference

Endpoints under `/api/jobs/n8n/` need the `X-N8N-SECRET` header. The others need your signed-in browser session.

| Endpoint | What it does |
| --- | --- |
| `POST /api/jobs/n8n/ingest-leads` | Body `{"leads":[{companyName, websiteUrl, roleTitle?, location?, description?, targetTrack?, region?, source?, jobUrl?, daysOpen?, companySize?}]}`. Drops US-only/W2 listings and known domains, keeps the first 20 new ones of the day, sets the timezone, runs the site check. The answer lists `accepted`, `duplicates`, `filteredOut`, `invalid` and `overQuota`. |
| `POST /api/jobs/n8n/auto-enrich?limit=25` | Finds a contact for waiting companies from the YC page and the company website, then writes their drafts. No address is guessed. The answer lists `enriched`, `stillWaiting` and `remaining`. |
| `POST /api/jobs/companies/auto-enrich` | The same, for the **Auto-enrich waiting companies** button (up to 40 at a time). |
| `GET /api/jobs/n8n/pending-enrichment` | Companies still waiting for a contact. |
| `POST /api/jobs/n8n/save-enrichment` | Body `{"companyId" or "websiteUrl", "contact": {fullName, role, workEmail, emailVerificationStatus, linkedinUrl}, "drafts"?}`. Saves the person and the three emails plus LinkedIn note. Drafts you send are checked; any that break a rule are replaced and the reasons are returned in `replacedBecause`. |
| `GET /api/jobs/n8n/due-sends?limit=2` | Approved emails that are due now, inside the local morning and the daily limits. Each one returned is reserved for 30 minutes so it cannot be sent twice. |
| `POST /api/jobs/n8n/mark-sent` | Body `{"messageId", "ok": true}` or `{"messageId", "ok": false, "error"}`. Moves the company forward and schedules the day 3 and day 7 follow-ups. Safe to call twice. |
| `POST /api/jobs/n8n/mark-replied` | Body `{"fromEmail"}` or `{"companyId"}`. Sets the company to `replied` (85%) and cancels what has not gone out. |
| `GET /api/jobs/dashboard` | Today's four counters, the funnel and the send queue. |
| `GET /api/jobs/companies?targetTrack=&region=&size=&status=&search=&page=` | The pipeline, filtered. `size` is `1-10`, `11-50`, `51-200`, `201+` or `unknown`. |
| `POST /api/jobs/companies/approve-all-today`, `POST /api/jobs/companies/:id/approve` | Approve and schedule. |
| `POST /api/jobs/companies/:id/contact` | Add a decision maker by hand. |
| `PUT /api/jobs/companies/:id/email` | Body `{"workEmail"}`. Adds an address to a contact that had none and rewrites the drafts. |
| `POST /api/jobs/companies/:id/sent-by-hand` | Records the first email as sent from your own mail window. |
| `POST /api/jobs/companies/import-csv` | Body `{"csv": "<file text>", "source"?}`. Imports new companies; guessed addresses are left out. |
| `POST /api/jobs/companies/find-emails`, `POST /api/jobs/companies/rewrite-drafts`, `POST /api/jobs/contacts/rewrite-linkedin-notes` | The **Look again for real emails**, **Rewrite these drafts** and **Rewrite LinkedIn notes** buttons. |
| `PATCH /api/jobs/messages/:id` | Edit a draft, set `loomVideoUrl`, or `{"retry": true}` for a failed email. |
| `PATCH /api/jobs/contacts/:id/linkedin-progress` | Body `{"status": "connection_sent" | "connected" | "dm_sent" | "replied" | "pending"}`. |
| `PATCH /api/jobs/companies/:id/status` | Body `{"status": "replied" | "interview_booked" | "completed_closed" | "skipped", "notes"?}`. |
| `POST /api/jobs/trigger-n8n-sync` | Starts workflow 01 now. |

Progress by status: discovered 10, contact found 25, ready to approve 40, approved 50, first email 60, follow-up 1 70, follow-up 2 80, replied 85, interview booked 95, closed 100. Skipped is 0.

## When something looks wrong

| You see | Cause and fix |
| --- | --- |
| **Run collector now** says n8n is not connected | `N8N_WEBHOOK_BASE_URL` or `N8N_API_KEY` is empty. Set both and restart the app. |
| "the collector workflow is not active" | Workflow 01 is imported but switched off. Activate it. |
| n8n nodes fail with 401 | The Header Auth value differs from `N8N_API_KEY`. |
| Approved, but nothing sends | n8n is not running, workflow 03 is off, or it is outside the target's 9:00 to 11:30 morning. The card shows the exact send time. |
| An email shows `failed` | The reason is on the card. Usually a wrong App Password. Fix it, then press **Retry**. |
| A reply was not noticed | The person answered from a different domain or a personal address. Press **They replied** on the card; it does the same thing. |
| Follow-ups are not threaded under the first email | They are sent as new messages with a `re:` subject. Gmail usually groups them; other mail clients may not. |

## Known limits

- The four workflow files were checked for valid structure, and the collector's code was run against the live YC list and a live Greenhouse board. They have not been run inside an n8n instance on this machine, so do the test in section 6 before you trust them with real sends. If your n8n version marks a node as outdated, open it and save it once.
- The site check reports only what it can prove: a missing or weak DMARC record, a missing SPF record, a `noindex` homepage, a missing meta description or viewport tag, or a slow homepage response. When it finds nothing, the pitch has no tip. It never makes one up.
- The free founder lookup was run against the live YC pages and websites of 19 real companies, without saving. It reads the data YC embeds in each company page; if YC changes that page, the lookup finds no founders and the companies simply stay under **Waiting for a contact**. An address read from a website is not tested against the mail server.
- A bounced email is recorded as a failed send only if Gmail rejects it straight away. A bounce that arrives later as a separate message is ignored by the reply detector; mark that company skipped by hand.
