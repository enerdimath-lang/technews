import type { ProjectWalkthrough } from "@/modules/portfolio/projectModules";

/** Written from this project's code, README and architecture notes on 28 Dec 2026. Edit the text here when the code changes. */
export const QUOTERING: ProjectWalkthrough = {
  "key": "quotering",
  "name": "QuoteRing",
  "oneLine": "QuoteRing helps home-service businesses (plumbers, electricians and similar) turn missed calls and other enquiries into leads, quotes and booked visits.",
  "stack": [
    "TypeScript (npm workspaces monorepo)",
    "Node.js 22",
    "Fastify 5 (HTTP API)",
    "PostgreSQL 17 with row-level security",
    "Drizzle ORM",
    "pg-boss (job queue inside PostgreSQL, no Redis)",
    "Zod (validation shared by server and browser)",
    "React 19 + React Router + TanStack Query (Vite)",
    "Twilio (calls and SMS)",
    "Anthropic Claude (assistant, mock by default)",
    "Stripe Checkout",
    "Google Calendar",
    "Jobber (CRM)",
    "S3-compatible or local file storage",
    "pino (logging)",
    "Vitest + Testing Library"
  ],
  "flow": {
    "title": "A missed call becomes a lead and a text back to the caller",
    "steps": [
      {
        "title": "Twilio calls our webhook",
        "detail": "A customer rings the business number. Twilio posts the call to the voice webhook in apps/api/src/routes/twilioWebhooks.ts, and later posts again to the dial or call-status webhook when the ringing ends with nobody answering."
      },
      {
        "title": "Check the signature and find the business",
        "detail": "The route checks the X-Twilio-Signature header with verifyTwilioSignature (channels/twilio.ts) and answers 403 if it is wrong. The business is found only from the called number in the phone_numbers table, and the event is saved once in webhook_events so a repeat from Twilio changes nothing."
      },
      {
        "title": "Mark the call missed and queue a job",
        "detail": "finishCall in messaging/calls.ts sets the row in the calls table to missed and, in the same database transaction, puts a telephony.recover-call job on the pg-boss queue. The API answers Twilio straight away with a short TwiML reply."
      },
      {
        "title": "The worker builds the lead",
        "detail": "apps/worker picks up the job and runs recoverMissedCall. It finds or creates the caller in contacts, creates a row in leads, adds a call_missed entry to timeline_events, tells the staff through the alerts module, and creates a reply text in messages after the send gate checks consent, opt-outs, test mode and quiet hours."
      },
      {
        "title": "Send the text through Twilio",
        "detail": "A second job, messaging.send, runs sendQueuedMessage. It checks the send gate again, marks the message as sending, and calls the Twilio Messages API through the ChannelSender adapter (a mock sender is used when Twilio is not configured)."
      },
      {
        "title": "Save the result and show it to the business",
        "detail": "The message row is updated to sent with Twilio's message id, and later delivery reports are stored in message_deliveries. The Calls page in apps/web refreshes every 30 seconds and shows the missed call, the new lead and whether the reply was sent or held back with the reason."
      }
    ]
  },
  "groups": [
    {
      "title": "Core domains (packages/core/src)",
      "modules": [
        {
          "id": "core-identity",
          "name": "Identity (accounts, sessions, businesses, plans)",
          "path": "packages/core/src/identity",
          "whatItDoes": "Handles sign-up, sign-in, two-step sign-in, sessions, team members, invitations, plans and the audit log. It also sends account emails like password resets.",
          "whyWeBuiltIt": "Every other feature needs to know who is asking and which business they belong to. Without it anyone could read another business's customers.",
          "howItWorks": "Passwords are hashed with Argon2, and session tokens are random values stored only as SHA-256 hashes in the sessions table. resolveTenantAccess looks up the user's row in memberships and maps the role to a fixed list of permissions. Two-step codes follow the TOTP standard (mfa_challenges, mfa_recovery_codes), invitations and reset links live in invitations and auth_tokens, and every sensitive action writes a row to audit_events. Emails go out through SMTP (nodemailer) or are written to a folder in development.",
          "interviewLine": "I built the identity module so that every request is tied to a session and a membership looked up on the server, and I never trust a business id sent by the browser."
        },
        {
          "id": "core-setup",
          "name": "Business setup",
          "path": "packages/core/src/setup",
          "whatItDoes": "Stores how a business works: its profile, locations, services and intake questions, price list, opening hours, holidays and service area. It also holds the onboarding checklist and the test/live switch.",
          "whyWeBuiltIt": "The assistant, the pricing and the booking rules all depend on this information. Without it the product would not know what the business offers or when it is open.",
          "howItWorks": "Each area has simple read and save functions over tables like business_profiles, locations, services, service_questions, price_items, service_areas, business_hours and holidays. Industry templates are plain data in templates.ts that can be applied safely more than once. The onboarding checklist is worked out from what is really stored, and going live is refused until the required items are done.",
          "interviewLine": "I keep all business configuration in one setup module, and the go-live checklist is computed from the real stored data instead of from a flag someone ticked."
        },
        {
          "id": "core-leads",
          "name": "Leads and contacts",
          "path": "packages/core/src/leads",
          "whatItDoes": "Creates and manages leads (a customer's request for work) and the contacts behind them. It also spots possible duplicate customers and lets staff merge them.",
          "whyWeBuiltIt": "A lead is the main thing the business works on. Without careful matching, the same customer calling twice would show up as two different people.",
          "howItWorks": "createLeadIn finds or creates a contact by phone or email (contacts, contact_identities), then writes the lead, its first timeline_events entry and the consent answers (consent_records) in one transaction. Uncertain matches are saved in duplicate_candidates for a person to review. The public request form uses a hidden trap field and a timing check to drop bots, and an idempotency key (a value that makes a repeated request create only one record) stops double submissions.",
          "interviewLine": "I built lead intake so a contact, a lead, its history entry and the consent answers are all saved in one transaction, so a request either fully exists or does not exist at all."
        },
        {
          "id": "core-channels",
          "name": "Channels (Twilio adapter)",
          "path": "packages/core/src/channels",
          "whatItDoes": "This is the only place that knows how Twilio talks. It checks Twilio's signatures, reads Twilio's webhook forms, builds call instructions (TwiML) and sends texts.",
          "whyWeBuiltIt": "If Twilio's format leaked into the whole codebase, changing or upgrading the provider would mean touching everything. Here it means touching one file.",
          "howItWorks": "types.ts defines a plain ChannelSender interface and a MockSender that sends nothing and records what it was asked to send. twilio.ts verifies the HMAC-SHA1 signature, parses voice, SMS and delivery events, and posts messages to Twilio's Messages API. factory.ts picks Twilio or the mock from configuration; WhatsApp support exists in the adapter but is switched off by a flag.",
          "interviewLine": "I put everything Twilio-specific behind one small interface, so the rest of the system only sees a simple send function and tests run against a mock sender."
        },
        {
          "id": "core-messaging",
          "name": "Messaging (calls, texts, numbers, send gate)",
          "path": "packages/core/src/messaging",
          "whatItDoes": "Records incoming calls and texts, recovers missed calls, sends outgoing texts and manages the business's phone numbers and opt-outs. It holds the send gate, the one check every outgoing message must pass.",
          "whyWeBuiltIt": "Texting customers has legal and trust rules. Without one central gate, some code path would eventually text someone who said STOP, or send the same text twice.",
          "howItWorks": "Provider events are saved once in webhook_events so repeats are ignored. sendGate checks in order: business active, number approved, test mode, plan allowance, channel, opt-out (suppressions), consent, rate and quiet hours, and a refusal is stored on the message with its reason. sendQueuedMessage runs as a pg-boss job, marks the row in messages as sending before calling the provider, and marks it unconfirmed instead of retrying if the result is unknown. STOP, START and HELP texts are handled here before anything else sees the message.",
          "interviewLine": "I built a single send gate that every outgoing message passes twice, once when it is created and once just before sending, so an opt-out that arrives in between is still respected."
        },
        {
          "id": "core-conversations",
          "name": "Conversations (inbox and website chat)",
          "path": "packages/core/src/conversations",
          "whatItDoes": "Powers the staff inbox: listing conversations, replying, assigning, and taking over from the assistant. It also runs the public website chat.",
          "whyWeBuiltIt": "Staff need one place to see and answer every customer thread. Without a clear take-over rule, a person and the assistant could both answer the same customer.",
          "howItWorks": "inbox.ts reads and updates conversations and messages under a lock per conversation; when a staff member writes, the assistant stops answering in that thread. outbound.ts sends on whatever channel the conversation uses: phone channels go through the send gate and the queue, website chat is simply stored. webchat.ts starts a chat with a secret token kept in the visitor's browser, limits a visitor to 30 messages an hour, and queues an ai.turn job for the assistant.",
          "interviewLine": "I designed the inbox so that the moment a team member replies, the conversation switches to human mode and the assistant stays silent until someone hands it back."
        },
        {
          "id": "core-ai",
          "name": "AI assistant",
          "path": "packages/core/src/ai",
          "whatItDoes": "Lets an assistant read a customer conversation and work out what the customer needs, then asks the next intake question. It hands over to a person when it is unsure or when it sees danger words.",
          "whyWeBuiltIt": "Customers who text after a missed call expect a quick answer. But a model that invents prices or bookings would be dangerous, so its powers have to be tightly limited.",
          "howItWorks": "provider.ts defines an AiProvider interface with a rule-based mock as the default and a Claude adapter (anthropic.ts) used only when configured. runAiTurn first checks for danger words with no model call, then asks the model for a structured description that must match a Zod schema (retried once, then sent to human review), then applies it using fixed rules in code. The model can only call read-only lookup tools from a fixed list, and every run is saved in ai_runs, ai_tool_calls and qualification_states. Settings for offering booking times and sharing prices are stored but not applied yet.",
          "interviewLine": "I built the assistant so the model only describes what the customer said, and plain code decides what to do next, so it can never invent a price or confirm a booking."
        },
        {
          "id": "core-scheduling",
          "name": "Scheduling (appointments and calendar)",
          "path": "packages/core/src/scheduling",
          "whatItDoes": "Books, moves, approves and cancels visits, offers free time slots and sends reminders. It can copy visits to the business's Google Calendar.",
          "whyWeBuiltIt": "The goal of every lead is a booked visit. Without locking, two people could book the same technician for the same time.",
          "howItWorks": "createAppointment checks the business's booking rules and holds a lock on the technician inside one transaction, so of two requests for the same time exactly one wins; the appointments table also refuses a double booking by itself. After a booking, a calendar.sync job writes the visit to Google Calendar using an OAuth token stored encrypted (AES-256-GCM) in calendar_connections. Reminder jobs are queued for the right time and only send if the visit is still at that time. A reconcile job every ten minutes re-queues calendar writes that got stuck.",
          "interviewLine": "I built booking so the appointment in our database is the source of truth, and the calendar sync is a retryable background job that can never block or lose a booking."
        },
        {
          "id": "core-evidence",
          "name": "Evidence (photos, videos, file storage)",
          "path": "packages/core/src/evidence",
          "whatItDoes": "Lets staff and customers upload photos and videos of a job, stores them privately, and has an image model describe each photo. Customers can upload through a link sent by text.",
          "whyWeBuiltIt": "A photo of the problem often decides the price and the visit. Customer photos are private, so a public file link would be a real leak.",
          "howItWorks": "Files are checked for type and size and saved through a FileStorage interface with local-folder, in-memory and S3 versions (the S3 request signing is written by hand). Records live in evidence_items and upload links in evidence_requests. Files are served only through short-lived signed links that expire after ten minutes. An evidence.analyse job asks the AI provider to describe the photo, the result must fit a strict schema, and a person can confirm or correct it; a daily job deletes files past the business's keep period.",
          "interviewLine": "I store uploads privately and only hand out signed links that expire in a few minutes, and the photo reading by the model is always marked as not reviewed until a person checks it."
        },
        {
          "id": "core-pricing",
          "name": "Pricing (rules, estimates, quotes)",
          "path": "packages/core/src/pricing",
          "whatItDoes": "Stores each business's pricing rules, works out an indicative price range for a lead, and manages quotes from draft to sent to accepted or declined.",
          "whyWeBuiltIt": "Sending a quote is how the business wins the job. Prices must be traceable, so nobody can argue later about which rules or which version the customer accepted.",
          "howItWorks": "Rules are saved as numbered versions in pricing_rule_versions and never edited in place. createEstimate runs a pure calculation from packages/shared and stores the result in estimates with the rule version used; the answer is a range or 'needs an inspection', never a firm price. Quotes keep every revision in quote_versions, large quotes need approval before sending, and sendQuote texts the customer a link with a secret token. A quote.follow-up job reminds the customer once if they have not answered.",
          "interviewLine": "I version every pricing rule change and every quote revision, so I can always show exactly which rules produced a price and which version the customer accepted."
        },
        {
          "id": "core-integrations",
          "name": "Integrations (Jobber, webhooks, API keys)",
          "path": "packages/core/src/integrations",
          "whatItDoes": "Connects QuoteRing to a business's other systems. It copies new leads to Jobber, sends signed webhook notifications, and gives out API keys for a small public API.",
          "whyWeBuiltIt": "Businesses already use other tools and do not want to type the same lead twice. Without careful retry rules, a retry would create duplicate customers on the other side.",
          "howItWorks": "Domain code writes a row to outbound_events in the same transaction as the change (an outbox, so the event exists only if the change was saved). A job every minute turns events into webhook_deliveries and sync_records. Webhooks are signed with HMAC-SHA256 and refuse private network addresses; the Jobber adapter uses OAuth and GraphQL and stores Jobber's ids so a retry updates instead of creating again. API keys are stored only as SHA-256 hashes in api_keys. The Jobber adapter was tested against recorded responses, not a real Jobber account.",
          "interviewLine": "I used the outbox pattern here: I record the event in the same transaction as the change, and a background job delivers it, so nothing is sent for a change that never committed."
        },
        {
          "id": "core-growth",
          "name": "Growth (payments, reviews, campaigns)",
          "path": "packages/core/src/growth",
          "whatItDoes": "Lets a business ask for payment on an accepted quote through Stripe, ask customers for reviews after a visit, and send text campaigns to past customers.",
          "whyWeBuiltIt": "Getting paid and getting repeat work is where the business sees the value. Payment status must be trustworthy, so it cannot depend on a page the customer happens to return to.",
          "howItWorks": "Each business saves its own Stripe key and webhook secret, encrypted, in payment_connections. requestPayment creates a Stripe Checkout page with an idempotency key and texts the link; a payment is marked paid in payments only from a Stripe webhook whose signature, amount and currency all match, and each notification is recorded once in payment_events. Review requests (review_requests) go to every customer with a completed visit, at most once in 90 days. Campaigns (campaigns, campaign_recipients) send each text through the send gate; today sending runs inside one web request, which the backlog says should move to a job. Stripe was not verified with a real account.",
          "interviewLine": "I only mark a payment as paid when a signed Stripe webhook says so and the amount matches, never from the page the customer returns to."
        },
        {
          "id": "core-analytics",
          "name": "Analytics (reports, CSV, PDF)",
          "path": "packages/core/src/analytics",
          "whatItDoes": "Calculates the dashboard figures for a chosen period and exports them as CSV files or a one-page PDF summary.",
          "whyWeBuiltIt": "The business wants to see what happened to its leads and money. Without honest figures, the product cannot prove it is recovering missed work.",
          "howItWorks": "getReportSummary computes each figure on request from the business's own rows, using the business's time zone for day boundaries, with a row cap per figure. The Paid figure stays 'not known' until Stripe is connected, instead of showing zero. pdf.ts is a tiny hand-written PDF writer (plain Helvetica text), so no rendering library is needed, and every export is written to the audit log.",
          "interviewLine": "I compute the reports live from the real rows and I show 'not known' instead of zero when the data source is not connected, so the numbers never mislead."
        },
        {
          "id": "core-alerts",
          "name": "Staff alerts",
          "path": "packages/core/src/alerts",
          "whatItDoes": "Tells the business's own people when something needs them, by email or text. For a reported danger, it texts the emergency contacts one after another until somebody responds.",
          "whyWeBuiltIt": "A recovered lead is useless if nobody at the business notices it. And if a customer reports a gas smell, someone must be reached for sure.",
          "howItWorks": "notifyStaff queues staff.email and staff.text jobs in the caller's transaction, based on the notification settings the business chose. raiseEmergency creates a row in emergency_alerts and starts a staff.emergency job that texts the next contact and queues the following step. The call-out stops when a contact answers by text or someone handles the conversation in the inbox.",
          "interviewLine": "I built an emergency call-out that works through the contact list step by step as queued jobs, and stops as soon as one person acknowledges."
        },
        {
          "id": "core-privacy",
          "name": "Privacy, retention and monitoring",
          "path": "packages/core/src/privacy",
          "whatItDoes": "Deletes a customer's personal data on request and removes old technical records on a schedule. It also reports the health of the job queues and exports the audit log.",
          "whyWeBuiltIt": "Customers have the right to be forgotten, and a business must be able to prove what it did. Without clean-up jobs, technical records would grow forever.",
          "howItWorks": "deleteContactData removes or blanks names, phone numbers, messages, notes and files across many tables in one transaction, but keeps amounts and opt-outs that the business must keep. runRetention deletes old rows from webhook_events, outbound_events and payment_events after fixed keeping periods (90, 30 and 400 days). monitoring.ts reads queue states and the last worker ping, and can put dead-letter jobs back in their queue.",
          "interviewLine": "I wrote customer deletion as one transaction that removes personal details but keeps the opt-out, because honouring a STOP still needs the number."
        }
      ]
    },
    {
      "title": "Core platform files (packages/core/src)",
      "modules": [
        {
          "id": "core-jobs",
          "name": "Job queue and job registry",
          "path": "packages/core/src/jobs.ts, packages/core/src/jobRegistry.ts",
          "whatItDoes": "Wraps the pg-boss library into a small JobQueue class and lists every background job the system knows, 21 in total, each with its payload shape and retry settings.",
          "whyWeBuiltIt": "Slow or failing work like sending a text must not block a web request. Using PostgreSQL as the queue means no Redis to run, and a job can be created in the same transaction as the data it belongs to.",
          "howItWorks": "defineJob gives each job a name, a Zod schema, a retry limit with growing pauses and a time limit. enqueue can take an open transaction, so the job only becomes visible if that transaction commits. work validates the payload again, logs start and finish, and after the last failed try the job moves to a dead-letter queue (a holding place for failed jobs) where it can be replayed. Payloads hold ids only, never personal data.",
          "interviewLine": "I use a Postgres-backed queue so I can save a record and enqueue its job in the same transaction, which means they both exist or neither does."
        },
        {
          "id": "core-vendor-fetch",
          "name": "Traced vendor fetch",
          "path": "packages/core/src/vendorFetch.ts",
          "whatItDoes": "A thin wrapper around fetch that writes one log line for every call to an outside service: which vendor, how long it took and the status.",
          "whyWeBuiltIt": "When Twilio or Stripe is slow or down, I need to see it in the logs at once. But URLs and bodies carry tokens and customer data, so they must not be logged.",
          "howItWorks": "tracedFetch takes a logger and a vendor name and returns a function with the same shape as fetch. It logs a vendor.call event with the method, host, status and duration, and a vendor.call_failed event with only the error name on a timeout. The request and response themselves are passed through untouched.",
          "interviewLine": "I wrap every outbound vendor call so I get timing and status in the logs, but only the host name is recorded, never the path, headers or body."
        },
        {
          "id": "core-logging",
          "name": "Logger and redaction",
          "path": "packages/core/src/logger.ts, packages/core/src/redact.ts",
          "whatItDoes": "Creates the shared JSON logger (pino) and automatically hides phone numbers, emails, tokens and message text in everything that is logged.",
          "whyWeBuiltIt": "Logs get copied to many places. If hiding personal data is left to each developer at each call site, someone will forget once.",
          "howItWorks": "Every object and message passes through redact before it is written. Fields with sensitive names are replaced completely, and any other string has emails and phone numbers masked. A helper also strips the bound values from failed database query errors before the job queue stores them, because those values can contain names and message text.",
          "interviewLine": "I made redaction part of the logger itself, so no call site can leak a phone number just by logging the wrong variable."
        },
        {
          "id": "core-config",
          "name": "Configuration",
          "path": "packages/core/src/config.ts",
          "whatItDoes": "Reads and validates every environment variable the API and the worker use, in one place.",
          "whyWeBuiltIt": "A missing or wrong setting should stop the app at start-up with a clear message, not cause a strange failure hours later.",
          "howItWorks": "One Zod schema describes every variable with its type and default, for example which channel and AI provider to use (mock by default). loadConfig validates the environment and throws a ConfigError that names the bad variables but never prints their values. No other file in the running apps is allowed to read process.env.",
          "interviewLine": "I validate all configuration at start-up with one schema, and the error message names the broken variable without ever printing its value."
        },
        {
          "id": "core-errors",
          "name": "Application errors",
          "path": "packages/core/src/errors.ts",
          "whatItDoes": "Defines AppError, the one error type whose message is safe to show to a caller, plus helpers like notFound, forbidden, conflict and ruleViolation.",
          "whyWeBuiltIt": "Unexpected errors can contain SQL or internal details. Without a clear line between safe and unsafe errors, those details would leak to users.",
          "howItWorks": "Domain code throws an AppError with a stable code such as not_found or rule_violation. The API's error handler turns AppError into the matching HTTP status and hides everything else behind internal_error. A small helper also recognises a PostgreSQL foreign-key violation.",
          "interviewLine": "I use one safe error type with stable codes, so the client can react to the code and anything unexpected is hidden behind a generic message."
        }
      ]
    },
    {
      "title": "API layer (apps/api/src)",
      "modules": [
        {
          "id": "api-app",
          "name": "API application shell",
          "path": "apps/api/src/app.ts, apps/api/src/main.ts, apps/api/src/errors.ts",
          "whatItDoes": "Builds the Fastify server: security headers, CORS, rate limits, cookies, every route group and the one error handler. main.ts starts it and shuts it down cleanly.",
          "whyWeBuiltIt": "Every route needs the same protections and the same error format. Setting them up once avoids one route forgetting them.",
          "howItWorks": "buildApp registers helmet, CORS with an allowlist, @fastify/rate-limit and cookies, then registers each route file under its prefix (/api/v1/t/:tenantId, /api/v1/public, /api/v1/platform, /webhooks). errors.ts turns AppError, Zod validation errors and framework errors into one JSON shape with a code and the request id. The app does not listen by itself, so tests drive it with app.inject.",
          "interviewLine": "I keep the API layer thin: it wires security, validation and routes, and all the business rules live in the core package."
        },
        {
          "id": "api-plugin-access",
          "name": "Access control plugin",
          "path": "apps/api/src/plugins/access.ts",
          "whatItDoes": "Decides who may call each route: public, signed-in user, member of a business with a permission, platform admin, or an API key. It also sets the session cookie and checks for CSRF (forged requests from another site).",
          "whyWeBuiltIt": "The most common security bug is a new endpoint that someone forgot to protect. This plugin makes that impossible.",
          "howItWorks": "Every route under /api must declare its access rule, and the server refuses to start if one does not. A preParsing hook runs before the body is read: it checks the CSRF header and Origin on writes, resolves the session from the cookie, looks up the membership and permission for tenant routes, and checks the plan feature. API key routes read a Bearer key instead and need no cookie.",
          "interviewLine": "I made every route declare who can call it, and the server will not even start if a route is missing that declaration."
        },
        {
          "id": "api-plugin-metrics",
          "name": "Metrics plugin",
          "path": "apps/api/src/plugins/metrics.ts",
          "whatItDoes": "Counts and times every HTTP request and renders the numbers in Prometheus text format, together with job queue states and when the worker was last seen.",
          "whyWeBuiltIt": "Without metrics you only learn about slow routes or a dead worker when a user complains.",
          "howItWorks": "An onResponse hook records the method, the route pattern (not the real path, which can hold ids) and the status class into in-memory counters and duration buckets. The /metrics route in routes/operations.ts renders them, and it only exists when a metrics token is configured and the caller presents it. Counters are per process, so a scraper has to add processes up.",
          "interviewLine": "I wrote a small metrics registry that labels requests by route pattern instead of the real path, so ids never end up in the metrics."
        },
        {
          "id": "api-plugin-throttle",
          "name": "Failure throttle plugin",
          "path": "apps/api/src/plugins/throttle.ts",
          "whatItDoes": "Counts failed attempts per key in a sliding time window. The auth routes use it to pause sign-in for an account after 8 failures in 15 minutes.",
          "whyWeBuiltIt": "A per-IP rate limit does not stop an attacker who guesses one account's password from many addresses.",
          "howItWorks": "FailureThrottle keeps a map of key to recent failure times in memory, drops old entries, and caps the number of tracked keys. It is per process, so with several API instances the real limit is multiplied; the backlog lists a shared store as needed before running more than one API process.",
          "interviewLine": "I added a per-account failure throttle on top of the per-IP limit, and I know it is in-memory today, so it needs a shared store before I scale out the API."
        },
        {
          "id": "api-routes-auth",
          "name": "Auth routes",
          "path": "apps/api/src/routes/auth.ts",
          "whatItDoes": "HTTP endpoints for register, login, the two-step code, logout, password reset and change, email verification, sessions and accepting invitations.",
          "whyWeBuiltIt": "These are the front door of the product, and the routes attackers try first.",
          "howItWorks": "Each route validates its body with a Zod schema from packages/shared, applies tight rate limits and the failure throttle, and calls the identity module in core. On success it sets an HttpOnly session cookie. Login and password reset answer the same way whether or not the email exists.",
          "interviewLine": "I made sign-in and password reset respond identically for known and unknown emails, so the API cannot be used to find out who has an account."
        },
        {
          "id": "api-routes-tenant",
          "name": "Tenant routes (business, team, invitations, audit)",
          "path": "apps/api/src/routes/tenant.ts",
          "whatItDoes": "Endpoints for one business: read and rename it, list and change team members, send and revoke invitations, and read the audit log.",
          "whyWeBuiltIt": "Owners need to manage who is on their team and see who did what.",
          "howItWorks": "All routes sit under /api/v1/t/:tenantId and declare a permission. The access plugin has already checked the membership, so the handlers just call identity/tenants.ts with the actor. Tables touched are tenants, memberships, invitations and audit_events.",
          "interviewLine": "I keep the tenant routes very thin, because the access hook has already proven the membership and permission before the handler runs."
        },
        {
          "id": "api-routes-setup",
          "name": "Setup routes",
          "path": "apps/api/src/routes/setup.ts",
          "whatItDoes": "Endpoints for the business configuration: profile, locations, templates, services and questions, service areas, hours, holidays, price items, assistant, emergency and notification settings, team skills, onboarding and the test/live mode.",
          "whyWeBuiltIt": "The setup screens in the web app need a clear API for each piece of configuration.",
          "howItWorks": "Reading needs settings:read and changing needs settings:write, with separate permissions for prices and assistant settings. Each handler validates input with shared Zod schemas and calls the matching function in core/setup. The mode route refuses to go live until the checklist is complete.",
          "interviewLine": "I gave prices and assistant settings their own permissions, because fewer people in a business should be able to see or change them."
        },
        {
          "id": "api-routes-leads",
          "name": "Lead routes",
          "path": "apps/api/src/routes/leads.ts",
          "whatItDoes": "Endpoints to list, create, view and update leads, assign them, add notes, record consent, text the customer, and review or merge duplicate contacts.",
          "whyWeBuiltIt": "Leads are the main work list of the business, so the web app needs full read and write access to them.",
          "howItWorks": "Lists use cursor pagination (the response returns a nextCursor instead of page numbers). Handlers call core/leads and core/conversations with the tenant actor, and the created lead supports an idempotency key. Every query inside runs through withTenant, so only that business's rows are visible.",
          "interviewLine": "I used cursor pagination on the lead list so it stays correct and fast even while new leads keep arriving."
        },
        {
          "id": "api-routes-telephony",
          "name": "Telephony routes",
          "path": "apps/api/src/routes/telephony.ts",
          "whatItDoes": "Endpoints for the business's phone numbers, missed-call reply settings, the list of calls, and the opt-out list.",
          "whyWeBuiltIt": "The business must set up its number and see every call and what reply was sent or held back.",
          "howItWorks": "Handlers call messaging/numbers.ts and messaging/calls.ts. They read and write phone_numbers, calls and suppressions, and recovery settings are stored on the business profile. A new number waits for approval by a platform admin before any provider event is matched to it.",
          "interviewLine": "I made new phone numbers wait for approval, so nobody can claim a number that belongs to another business and receive its calls."
        },
        {
          "id": "api-routes-twilio-webhooks",
          "name": "Twilio webhook routes",
          "path": "apps/api/src/routes/twilioWebhooks.ts",
          "whatItDoes": "Receives events from Twilio: incoming call, call screening, dial result, call status, incoming SMS and SMS delivery status.",
          "whyWeBuiltIt": "This is the entry point of the whole product. A missed call can only be recovered if this endpoint is reliable and cannot be faked.",
          "howItWorks": "These routes have no session, so each request is trusted only after its X-Twilio-Signature is verified. The business is found from the called number only. Handlers call handleIncomingCall, finishCall, handleInboundMessage and handleDeliveryEvent in core, and reply with TwiML; replies to customers are never sent in the response, always through the queue. Every handler is safe to receive the same event twice.",
          "interviewLine": "I built the Twilio webhooks to verify the signature first and to be idempotent, meaning Twilio can deliver the same event twice and nothing happens twice."
        },
        {
          "id": "api-routes-conversations",
          "name": "Conversation and chat routes",
          "path": "apps/api/src/routes/conversations.ts",
          "whatItDoes": "Endpoints for the staff inbox (list, read, reply, assign, set AI mode, set status, mark read) and the public website chat.",
          "whyWeBuiltIt": "Staff need to answer customers from the web app, and website visitors need a way to start a chat without an account.",
          "howItWorks": "Inbox routes need a tenant permission and call conversations/inbox.ts. The public chat routes sit under /api/v1/public/b/:slug/chat; the chat's secret token travels in a header so it never shows up in a URL or a log. A new chat message queues an ai.turn job.",
          "interviewLine": "I pass the public chat token in a header instead of the URL, so it never ends up in server logs or browser history."
        },
        {
          "id": "api-routes-scheduling",
          "name": "Scheduling routes",
          "path": "apps/api/src/routes/scheduling.ts",
          "whatItDoes": "Endpoints for booking rules, free slots, creating and changing appointments, visit notes and outcomes, and connecting Google Calendar.",
          "whyWeBuiltIt": "The calendar screens need them, and the Google sign-in flow needs a callback address on our side.",
          "howItWorks": "Tenant routes call core/scheduling. The Google callback at /api/v1/integrations/google/callback checks the signed-in user's membership and a one-time state value before it stores the encrypted token. A calendar-retry route lets a person re-queue a failed calendar write.",
          "interviewLine": "I check both the user's membership and a one-time state value in the OAuth callback, so the callback cannot be replayed to connect someone else's calendar."
        },
        {
          "id": "api-routes-pricing",
          "name": "Pricing and quote routes",
          "path": "apps/api/src/routes/pricing.ts",
          "whatItDoes": "Endpoints for pricing rules and their versions, estimates, and the full quote life cycle. Also the public page where a customer accepts or declines a quote.",
          "whyWeBuiltIt": "Staff build and send quotes from the web app, and the customer needs a simple link to answer without logging in.",
          "howItWorks": "Tenant routes call core/pricing with the right permission. The public routes under /api/v1/public/b/:slug/quote take the link's token in an x-link-token header. A decision can be given once; repeating the same answer changes nothing and a different answer is refused.",
          "interviewLine": "I made the customer's accept or decline safe to repeat, so a double click or a retry cannot change the outcome."
        },
        {
          "id": "api-routes-evidence",
          "name": "Evidence and file routes",
          "path": "apps/api/src/routes/evidence.ts",
          "whatItDoes": "Endpoints to upload, list, review and delete photos and videos of a lead, to create customer upload links, and to serve a file through a signed link.",
          "whyWeBuiltIt": "Uploads are risky input, and photos are private data, so both need a careful, dedicated path.",
          "howItWorks": "A body parser in this plugin accepts only the allowed photo and video types as raw bytes. The public upload routes are opened by a token, and the /api/v1/files/:tenantId/:evidenceId route serves a file only when the signed link is valid and not expired. Today an upload is held whole in memory, which the backlog lists as an open item.",
          "interviewLine": "I serve private photos through short-lived signed links, because an image tag cannot send a session header."
        },
        {
          "id": "api-routes-reports",
          "name": "Report routes",
          "path": "apps/api/src/routes/reports.ts",
          "whatItDoes": "Endpoints for the dashboard summary, a CSV export and a PDF summary.",
          "whyWeBuiltIt": "Owners want to see results and take the data out for their own records.",
          "howItWorks": "Three GET routes call core/analytics for a date range. Exports are sent as file downloads, and each export is recorded in the audit log by the core function.",
          "interviewLine": "I record every export in the audit log, so there is always a trace of who took customer data out and for which dates."
        },
        {
          "id": "api-routes-integrations",
          "name": "Integration routes and public API",
          "path": "apps/api/src/routes/integrations.ts",
          "whatItDoes": "Endpoints to connect Jobber, manage webhook addresses and API keys, view and retry failed syncs, plus the public API at /api/v1/ext for a business's own servers.",
          "whyWeBuiltIt": "Businesses need to connect their tools by themselves and see clearly when a sync failed.",
          "howItWorks": "Management routes need the integrations:manage permission and the plan feature. The Jobber callback finishes the OAuth flow. The public API has two routes, GET and POST /leads, protected by a Bearer API key with scopes, and POST accepts an Idempotency-Key header. Secrets and keys are shown once when created and never again.",
          "interviewLine": "I show a new API key or webhook secret exactly once and store only a hash or an encrypted value, so a database leak does not expose usable keys."
        },
        {
          "id": "api-routes-growth",
          "name": "Growth routes and Stripe webhook",
          "path": "apps/api/src/routes/growth.ts",
          "whatItDoes": "Endpoints for the Stripe connection, payments, review settings and requests, campaigns, the customer feedback page, and the Stripe webhook at /webhooks/stripe/:tenantId.",
          "whyWeBuiltIt": "The payment, review and campaign screens need them, and Stripe needs an address to tell us a payment succeeded.",
          "howItWorks": "Tenant routes call core/growth. The Stripe webhook keeps the request body as raw bytes, because the signature covers the exact bytes, and verifies it with that business's own secret before reading anything. The feedback routes are public and opened by a token.",
          "interviewLine": "I keep the Stripe webhook body as raw bytes and verify it with each business's own secret before I read a single field."
        },
        {
          "id": "api-routes-operations",
          "name": "Operations routes (plan, data deletion, jobs, metrics)",
          "path": "apps/api/src/routes/operations.ts",
          "whatItDoes": "Endpoints to read the plan and usage, delete a customer's data, export the audit log, and for platform admins to change plans, view job queues and retry dead jobs. It also serves /metrics.",
          "whyWeBuiltIt": "Running a real service needs tools to see queue health, replay failed jobs and honour deletion requests.",
          "howItWorks": "Tenant routes call core/privacy and identity/plans. Platform routes under /api/v1/platform need the platform role. /metrics only exists when a metrics token is set and compares the caller's token in constant time.",
          "interviewLine": "I added a way to view and replay dead-letter jobs from the platform console, so a failed job is visible and recoverable instead of silently lost."
        },
        {
          "id": "api-routes-platform",
          "name": "Platform admin routes",
          "path": "apps/api/src/routes/platform.ts",
          "whatItDoes": "Endpoints for platform administrators: list, suspend and reactivate businesses, approve phone numbers, list, disable and enable users, and reset a user's two-step sign-in.",
          "whyWeBuiltIt": "Someone has to run the platform itself, approve numbers and stop abuse.",
          "howItWorks": "Every route declares platform access, and each core function checks the platform role again and writes an audit event. Granting the platform role has no web route at all; it is done by a command-line script, so a stolen web session cannot create an admin.",
          "interviewLine": "I deliberately left granting the admin role out of the API, so it can only be done from the command line by someone with database access."
        },
        {
          "id": "api-routes-public",
          "name": "Public request form routes",
          "path": "apps/api/src/routes/public.ts",
          "whatItDoes": "Two endpoints anyone can reach: one loads a business's public request form, and one submits a request that becomes a lead.",
          "whyWeBuiltIt": "Customers need a way to ask for a quote without an account. Public forms attract bots, so they need protection.",
          "howItWorks": "The business is named only by the slug in the URL; no tenant id is accepted from the caller. The submit route calls submitPublicRequest in core/leads, which drops submissions that look automated and answers the same way either way, so a bot learns nothing. There is no CAPTCHA yet; a trap field, a timing check and a rate limit are what run today.",
          "interviewLine": "I answer bot submissions exactly like real ones but store nothing, so automated senders cannot tell they were filtered."
        },
        {
          "id": "api-routes-health",
          "name": "Health routes",
          "path": "apps/api/src/routes/health.ts",
          "whatItDoes": "Three small endpoints: /healthz says the process is alive, /readyz says the database and job queue are reachable, and /api/v1/meta returns the app version.",
          "whyWeBuiltIt": "A hosting platform needs to know when to restart a process and when it is safe to send it traffic.",
          "howItWorks": "/healthz always answers. /readyz runs a select 1 on the PostgreSQL pool and asks the JobQueue if its schema is installed, and returns 503 if either check fails.",
          "interviewLine": "I separated liveness from readiness, so a database outage takes the API out of rotation without restarting it in a loop."
        }
      ]
    },
    {
      "title": "Worker, database and shared packages",
      "modules": [
        {
          "id": "worker-app",
          "name": "Background worker",
          "path": "apps/worker/src",
          "whatItDoes": "A separate Node process that runs every background job: sending texts and emails, assistant turns, calendar and Jobber sync, webhook delivery, photo reading, reminders and clean-up.",
          "whyWeBuiltIt": "Slow and retryable work must not run inside a web request. A separate process can retry on failure and be scaled on its own.",
          "howItWorks": "main.ts builds the dependencies (database pool, sender, AI provider, mailer, storage) and starts the JobQueue with supervise on. handlers.ts registers one small handler per job that just calls a function in core and logs the outcome with ids only. registerSchedules sets the cron jobs: a ping and event dispatch every minute, auth clean-up hourly, calendar reconcile every ten minutes, and file and data retention daily.",
          "interviewLine": "I kept the worker as thin wrappers around core functions, so the same business logic is tested once and used by both the API and the worker."
        },
        {
          "id": "pkg-db",
          "name": "Database package (schema, migrations, tenant isolation)",
          "path": "packages/db",
          "whatItDoes": "Holds the Drizzle table definitions, the SQL migrations, and the helpers that scope every query to one business.",
          "whyWeBuiltIt": "This is a multi-tenant product: many businesses share one database. One forgotten filter must never show one business another's customers.",
          "howItWorks": "withTenant opens a transaction and sets app.tenant_id for that transaction only. Every tenant-owned table has a row-level security policy (a rule inside PostgreSQL that hides rows of other tenants) comparing tenant_id to that setting, and the app connects as a non-superuser role that cannot bypass it. After migrations, enforceRlsGuard fails the run if any table with a tenant_id column has no policy. Ids are time-ordered UUID v7.",
          "interviewLine": "I enforce tenant isolation in three layers, and the last one is row-level security in Postgres, so a query that forgets the tenant returns nothing instead of someone else's data."
        },
        {
          "id": "pkg-shared",
          "name": "Shared package (schemas and pure calculations)",
          "path": "packages/shared",
          "whatItDoes": "Holds the Zod schemas for every API request and response, the permission and plan lists, error codes, and pure calculations like quote totals, estimates and opening hours.",
          "whyWeBuiltIt": "The server and the browser must agree on data shapes. Without a shared package they drift apart and bugs appear at the boundary.",
          "howItWorks": "The API uses the schemas to validate requests and responses, and the web app uses the same schemas for types and to parse what the server returns. Pure functions like computeEstimate and the quote totals have no database or network access, so they run the same on both sides. The package imports nothing else from the workspace.",
          "interviewLine": "I share one set of Zod schemas between the server and the browser, so a contract change breaks at compile time instead of in production."
        },
        {
          "id": "pkg-ui",
          "name": "UI package (design tokens and components)",
          "path": "packages/ui",
          "whatItDoes": "A small set of accessible React components (Button, Card, Fields, Table, Alert, Badge, ConfirmButton, PageHeader, Spinner, States, SkipLink) and a CSS file of design tokens.",
          "whyWeBuiltIt": "Screens should look and behave the same everywhere, and a redesign should not mean editing every page.",
          "howItWorks": "styles.css defines CSS custom properties for colour, type, space, radius and shadow. Components use only those tokens, and the pages in apps/web use only these components and tokens.",
          "interviewLine": "I built the screens on a small token-based component set, so a new visual design can be applied by changing tokens instead of every page."
        },
        {
          "id": "scripts",
          "name": "Operations scripts",
          "path": "scripts",
          "whatItDoes": "Command-line tools: create the database and app role, run migrations, back up and restore-check, smoke test, load test, and grant the platform admin role.",
          "whyWeBuiltIt": "Deploying and operating a real system needs repeatable commands, and a backup that was never restored is not a real backup.",
          "howItWorks": "db-migrate.ts applies migrations, installs the pg-boss queues and runs the row-level security check using a privileged database role that the running app never uses. restore-check.ts restores a backup into a scratch database and verifies it. smoke.ts only sends read-only or must-be-refused requests, so it is safe against production. The root Dockerfile is marked in its own comments as not yet build-tested.",
          "interviewLine": "I wrote a restore-check script that actually restores the backup into a scratch database, because I do not trust a backup until I have seen it restore."
        }
      ]
    },
    {
      "title": "Web app (apps/web/src)",
      "modules": [
        {
          "id": "web-shell",
          "name": "App shell (routing, layouts, API client, session)",
          "path": "apps/web/src/App.tsx, apps/web/src/layouts, apps/web/src/lib",
          "whatItDoes": "The frame of the React app: all routes, the two page layouts with navigation, the one API client, the session and permission gates, and small formatting helpers for money and dates.",
          "whyWeBuiltIt": "Every screen needs the same way to call the API, the same login check and the same navigation.",
          "howItWorks": "App.tsx defines routes with React Router and lazy-loads pages. lib/api.ts is the only place that calls the API: it sends the session cookie, adds the CSRF header on writes and parses the answer with a Zod schema. session.tsx provides RequireAuth, TenantGate and PlatformGate; they hide what a role cannot do, but the server still decides. TanStack Query caches data and lists refresh every 30 seconds.",
          "interviewLine": "I route every API call through one client that validates responses with the shared schemas, and I treat hiding buttons as a convenience because the server enforces the real rules."
        },
        {
          "id": "web-auth-account",
          "name": "Auth and account pages",
          "path": "apps/web/src/pages/auth, apps/web/src/pages/AccountPage.tsx, apps/web/src/pages/TwoStepCard.tsx",
          "whatItDoes": "Screens for login, register, forgot and reset password, email verification, accepting an invitation, and the account page with sessions and two-step sign-in setup.",
          "whyWeBuiltIt": "Users need to get in, recover access and secure their account by themselves.",
          "howItWorks": "Forms post to the /api/v1/auth routes through the API client and show field errors returned by the server. The login page handles the extra code step when two-step sign-in is on. The session lives in an HttpOnly cookie, so nothing sensitive is kept in localStorage.",
          "interviewLine": "I keep the session in an HttpOnly cookie that JavaScript cannot read, so a script injection cannot steal the login."
        },
        {
          "id": "web-tenant",
          "name": "Business workspace pages",
          "path": "apps/web/src/pages/tenant",
          "whatItDoes": "The overview page with today's cards, plus the team page, business settings, the plan page and the audit log page.",
          "whyWeBuiltIt": "Owners need a home screen and a place to manage their team, plan and account history.",
          "howItWorks": "Each page reads from the tenant routes with TanStack Query, with query keys that start with the tenant id. The team page manages members and invitations, and the audit page lists and exports audit events.",
          "interviewLine": "I start every query key with the tenant id, so switching business can never show cached data from the previous one."
        },
        {
          "id": "web-setup",
          "name": "Setup pages",
          "path": "apps/web/src/pages/setup",
          "whatItDoes": "Screens for the onboarding checklist, services and questions, hours, service area, price list, pricing rules, booking rules, phone number, assistant and alert settings.",
          "whyWeBuiltIt": "A business must be able to configure the product alone before it goes live.",
          "howItWorks": "Each page loads and saves one area through the setup, telephony, pricing and scheduling routes. The setup page shows the checklist computed by the server and the test/live switch. Assistant settings that are stored but not applied yet are hidden on the assistant page.",
          "interviewLine": "I hide settings in the UI that the backend does not act on yet, so the screen never promises something the system does not do."
        },
        {
          "id": "web-leads",
          "name": "Leads pages",
          "path": "apps/web/src/pages/leads",
          "whatItDoes": "The lead list with filters, the lead detail page with timeline, notes, photos and related quotes and visits, duplicate review, and the delete-customer-data action.",
          "whyWeBuiltIt": "This is where staff spend their day: finding the next lead to act on and seeing its full story.",
          "howItWorks": "LeadsPage reads the cursor-paginated list. LeadDetailPage combines the lead, its timeline, the evidence section (upload, review) and the related card. Delete customer data calls the privacy endpoint after a confirmation.",
          "interviewLine": "I put the whole story of a lead on one page, from the missed call to the quote and the visit, so staff do not have to jump between screens."
        },
        {
          "id": "web-inbox",
          "name": "Inbox pages",
          "path": "apps/web/src/pages/inbox",
          "whatItDoes": "The conversation list and the conversation page where staff read messages, reply, assign, and take over from or hand back to the assistant.",
          "whyWeBuiltIt": "Staff need to see what the assistant said and step in at any time.",
          "howItWorks": "The pages call the conversation routes and refresh on a timer; there is no live socket connection. Messages that were not sent show the reason, such as an opt-out or quiet hours.",
          "interviewLine": "I show staff the exact reason whenever a text was held back, so they know whether to call the customer instead."
        },
        {
          "id": "web-calls",
          "name": "Calls page",
          "path": "apps/web/src/pages/calls",
          "whatItDoes": "Lists incoming calls with their status (answered, missed, failed), the linked lead, and whether the missed-call reply was sent or blocked.",
          "whyWeBuiltIt": "It shows the core promise of the product: every missed call is visible and followed up.",
          "howItWorks": "CallsPage reads /calls with a status filter and cursor paging, and refetches every 30 seconds. Each row links to the lead that the recovery job created.",
          "interviewLine": "I built the calls page so a business can see, for every missed call, the lead it became and the exact status of the reply text."
        },
        {
          "id": "web-schedule",
          "name": "Schedule pages",
          "path": "apps/web/src/pages/schedule",
          "whatItDoes": "The list of visits, the booking page with a time picker, and the appointment page to move, approve, cancel, add notes and record the outcome.",
          "whyWeBuiltIt": "Booking the visit is the goal of every lead, so it must be quick and must respect the business's rules.",
          "howItWorks": "BookPage loads free slots from the server and posts the booking; the server makes the final check, so a slot taken in the meantime is refused cleanly. Times are shown in the business's time zone, not the device's. It is a list view; a drag-and-drop calendar grid is not built.",
          "interviewLine": "I always display visit times in the business's own time zone, so a dispatcher travelling elsewhere still sees the right local time."
        },
        {
          "id": "web-quotes",
          "name": "Quotes pages",
          "path": "apps/web/src/pages/quotes",
          "whatItDoes": "The quote list, the quote editor with line items and live totals, approval and sending, and the payments card.",
          "whyWeBuiltIt": "Staff need to build an accurate quote fast and see its status from draft to paid.",
          "howItWorks": "QuoteLines edits the lines and computes totals in the browser with the same shared function the server uses. Money is typed as text and converted to whole cents with string arithmetic, never floats. PaymentsCard asks for payment through the growth routes.",
          "interviewLine": "I handle money as whole cents everywhere and use the same totals function in the browser and on the server, so the two can never disagree."
        },
        {
          "id": "web-reports",
          "name": "Reports page",
          "path": "apps/web/src/pages/reports",
          "whatItDoes": "Shows the dashboard figures for a chosen period and offers CSV and PDF downloads.",
          "whyWeBuiltIt": "Owners want proof of what the product recovered for them.",
          "howItWorks": "The page calls /reports/summary for a date range and links to the export routes. Figures the system cannot know, like Paid without Stripe, are shown as not known. There are no charts or period comparisons yet.",
          "interviewLine": "I kept estimated, booked and paid amounts as separate lines on the report, because adding them together would overstate the result."
        },
        {
          "id": "web-integrations",
          "name": "Integrations page",
          "path": "apps/web/src/pages/integrations",
          "whatItDoes": "One page to connect Jobber and Stripe, manage webhook addresses and API keys, and see and retry failed syncs and deliveries.",
          "whyWeBuiltIt": "Owners should be able to connect their tools and fix a failed sync without asking for support.",
          "howItWorks": "The page calls the integration and growth routes. A new webhook secret or API key is displayed once at creation. The field mapping sent to Jobber is shown before connecting.",
          "interviewLine": "I show the business exactly which fields will be copied to Jobber before they connect, so there are no surprises about what data leaves the system."
        },
        {
          "id": "web-campaigns-reviews",
          "name": "Campaigns and reviews pages",
          "path": "apps/web/src/pages/campaigns, apps/web/src/pages/reviews",
          "whatItDoes": "Screens to build a text campaign, preview who will and will not receive it and why, send it and see results, plus the review request settings and list.",
          "whyWeBuiltIt": "Repeat business and reviews matter to a local business, but marketing texts are only allowed with consent.",
          "howItWorks": "The campaign preview calls the server, which lists each excluded customer with the rule that excluded them (no phone, opt-out, no marketing consent, recent campaign). Results are counted by timing after the send, and the page says this is not proof the campaign caused them.",
          "interviewLine": "I show a preview of who a campaign will skip and why before anything is sent, so consent rules are visible instead of hidden."
        },
        {
          "id": "web-platform",
          "name": "Platform console pages",
          "path": "apps/web/src/pages/platform, apps/web/src/pages/SystemStatusPage.tsx",
          "whatItDoes": "Admin screens to manage businesses, users and phone-number approvals, view job queues and retry dead jobs, and a system status page.",
          "whyWeBuiltIt": "The people running the platform need to see its health and act on problems without touching the database.",
          "howItWorks": "PlatformGate shows these pages only to platform admins, and the API checks the role again. JobsPage reads queue states from /api/v1/platform/jobs and can re-queue dead-letter jobs.",
          "interviewLine": "I gave the platform console a jobs page, so a failed background job can be seen and retried from a screen."
        },
        {
          "id": "web-public",
          "name": "Public customer pages",
          "path": "apps/web/src/pages/public",
          "whatItDoes": "Pages a customer opens without an account: the request form, website chat, the quote page to accept or decline, the feedback page, and the photo upload page.",
          "whyWeBuiltIt": "Customers will not create an account just to ask for a quote or send a photo.",
          "howItWorks": "Each page is opened by the business slug and, where needed, a secret token from a texted link (routes like /r/:slug, /c/:slug, /q/:slug/:token, /f/:slug/:token, /u/:slug/:token). The token is sent to the API in a header. The pages are built mobile first.",
          "interviewLine": "I built the customer pages around secret links instead of accounts, because a customer should be able to answer a quote in one tap from a text."
        },
        {
          "id": "web-demo",
          "name": "Demo sandbox",
          "path": "apps/web/src/pages/demo",
          "whatItDoes": "A page at /demo that replays one missed call with sample data, so anyone can see the product without an account.",
          "whyWeBuiltIt": "It is the fastest way to show what the product does without setting up Twilio or a database.",
          "howItWorks": "It calls no API and stores nothing. The scenario text comes from scenarios.ts and the photo reading is a prepared sample; only the quote arithmetic is live, using the shared quote totals function. It is a scripted replay, not the real pipeline.",
          "interviewLine": "I added a no-login demo that replays a missed call with sample data, and I am clear that it is a scripted sandbox and not the live system."
        }
      ]
    }
  ]
};
