import type { ProjectWalkthrough } from "@/modules/portfolio/projectModules";

/** Written from this project's code, README and architecture notes on 28 Dec 2026. Edit the text here when the code changes. */
export const MOBIUS_MAILER: ProjectWalkthrough = {
  "key": "mobius-mailer",
  "name": "Mobius Mailer",
  "oneLine": "A self-hosted email platform and KumoMTA control plane: one app to set up mail servers, manage contacts, send campaigns and transactional mail, read replies, watch delivery, protect sender reputation and bill customers.",
  "stack": [
    "NestJS (TypeScript, Node.js 22)",
    "TypeORM plus raw parameterised SQL",
    "PostgreSQL 16 (also used as the job queue, no Redis)",
    "React 18 + Vite + Ant Design frontend",
    "KumoMTA (HTTP inject, log hook, kcli over SSH)",
    "Mail providers: SendGrid, Brevo, Resend, SparkPost, SMTP relay (nodemailer)",
    "Stripe (REST over fetch)",
    "LLM adapters: Anthropic and OpenAI (plain HTTPS)",
    "node-ssh for server access, imapflow for IMAP",
    "Vitest and Playwright for tests",
    "Docker Compose, Render and Vercel deploy files"
  ],
  "flow": {
    "title": "A campaign email goes from the Send Now click to a delivery result on the campaign report",
    "steps": [
      {
        "title": "Entry point: the Send Now click",
        "detail": "The React frontend calls POST /api/v1/campaigns/:id/send-now. The identity guards check the access token and the campaigns.send permission, then the campaigns module moves the campaign to scheduled and puts a campaigns.start job on the queue."
      },
      {
        "title": "Validation and the suppression check",
        "detail": "The campaigns.start job freezes the content and copies the audience into campaign_recipients, leaving out unsubscribed contacts and anyone on the suppressions table (the do-not-send list). Each campaigns.batch job then calls SendingService.send, which checks the workspace, the verified sender domain, suppression again (it refuses if the check itself fails), consent and plan limits."
      },
      {
        "title": "Queue and worker",
        "detail": "The send pipeline saves one row in messages and adds one to usage_counters in a single transaction, records a queued event, and adds a sending.dispatch job to the jobs table in PostgreSQL. A worker claims the job with FOR UPDATE SKIP LOCKED, so two workers never take the same message."
      },
      {
        "title": "External system: KumoMTA or a mail provider",
        "detail": "The dispatch job checks suppression one more time, then hands the message to the adapter that routing picked. For KumoMTA that is an HTTP call to /api/inject/v1 with X-Mobius-Message-Id and X-Mobius-Route headers; otherwise it is SendGrid, Brevo, Resend, SparkPost or an SMTP relay. Acceptance is saved as a sent event, never as delivered."
      },
      {
        "title": "Database save: the delivery event",
        "detail": "KumoMTA posts its log records back to POST /ingest/kumomta/:serverId (providers post to /ingest/email/:provider). The logevents module stores them in log_events and ingest_batches, and a job writes delivered, bounced or complained rows into message_events. A hard bounce or complaint also adds the address to suppressions."
      },
      {
        "title": "Final result the user sees",
        "detail": "The campaign report calls GET /api/v1/campaigns/:id/analytics and the recipients list. It shows sent, delivered, bounced, opened and clicked as separate numbers read from message_events, and a dash where nothing was measured."
      }
    ]
  },
  "groups": [
    {
      "title": "Sending pipeline",
      "modules": [
        {
          "id": "mod-sending",
          "name": "Send pipeline",
          "path": "backend/src/modules/sending",
          "whatItDoes": "The one path every email takes, whether it comes from a campaign, a workflow, a sequence, an inbox reply or the transactional API. It also handles open and click tracking links and unsubscribe links.",
          "whyWeBuiltIt": "With one pipeline, every rule (do-not-send list, consent, limits) is applied in one place. Without it each feature would send its own way and some would skip a safety check.",
          "howItWorks": "SendingService.send validates the request, checks the abuse pause, suppression, the deliverability gate, consent and plan limits, asks routing for a channel, then builds the tracking links and unsubscribe headers. It saves a row in messages plus usage_counters in one transaction and queues a sending.dispatch job that calls the provider adapter. Results come back as rows in message_events; an idempotency key (a unique key so a retry does not send twice) is kept per workspace.",
          "interviewLine": "I built a single send pipeline that every feature must go through, so suppression, consent and limits are checked once and in the same order for every email."
        },
        {
          "id": "mod-suppression",
          "name": "Suppression list",
          "path": "backend/src/modules/suppression",
          "whatItDoes": "Keeps the do-not-send list: addresses that bounced, complained, unsubscribed or were blocked by hand. Some entries are global and some belong to one workspace.",
          "whyWeBuiltIt": "Mailing people who bounced or complained damages sender reputation and can break the law. Without this list the platform would keep mailing them.",
          "howItWorks": "SuppressionService stores entries in the suppressions table and answers bulk checks before every send. It also takes KumoMTA log records, counts them into delivery_stats_daily, writes delivery_reports and adds hard bounces and complaints to the list, using log_event_keys so a repeated record is not applied twice. Erased contacts are kept as a SHA-256 hash so they stay blocked without being readable.",
          "interviewLine": "I keep a global and per-workspace suppression list, and the send pipeline fails closed on it, meaning if the check cannot run the email is not sent."
        },
        {
          "id": "mod-routing",
          "name": "Smart routing and channels",
          "path": "backend/src/modules/routing",
          "whatItDoes": "Decides which sending channel a message leaves through. A channel is a KumoMTA pool or a relay provider such as Amazon SES, Mailgun or SparkPost.",
          "whyWeBuiltIt": "Different mail needs different routes, and a channel with bad results should stop taking mail. Without routing everything would go out through one path with no failover.",
          "howItWorks": "It stores channels in SendingChannel, rules in RoutingRule and daily counts in ChannelUsage. RoutingService.decide looks at the sandbox state, the rules, channel health from log_events and delivery_reports, and limits. Scheduled jobs refresh the health numbers and run a failover check, and it can rewrite the routing files on a KumoMTA server over SSH without a restart.",
          "interviewLine": "I built rule-based routing with health scores per channel, so mail moves to the next channel when one is paused or doing badly."
        },
        {
          "id": "mod-sandbox",
          "name": "New workspace sandbox",
          "path": "backend/src/modules/sandbox",
          "whatItDoes": "Puts every new workspace in a sandbox state until it has shown good sending behaviour, then graduates it.",
          "whyWeBuiltIt": "A brand new account is the most likely to be a spammer. Without a sandbox one bad signup could hurt the shared IPs for everyone.",
          "howItWorks": "SandboxService keeps one row per workspace in WorkspaceSandbox and caches the state for 30 seconds because routing asks for it on every message. An hourly job reads delivery numbers from log_events and graduates workspaces that earned it. An administrator can graduate a workspace early or send it back, with a required note.",
          "interviewLine": "I added a sandbox for new workspaces so they must build a clean sending record before they get full access to the shared sending channels."
        },
        {
          "id": "mod-providerevents",
          "name": "Provider events and delivery reports",
          "path": "backend/src/modules/providerevents",
          "whatItDoes": "Receives bounce, complaint and unsubscribe webhooks from outside providers and turns them into one common event shape.",
          "whyWeBuiltIt": "Each provider reports problems in its own format. Without this module a bounce at Amazon SES or Mailgun would never reach our suppression list.",
          "howItWorks": "Providers post to /ingest/provider/:channelId/:token; it checks the secret in the path plus the Amazon SNS or Mailgun signature. ProviderIngestService converts the event to a ProviderReport, claims a dedupe key in log_event_keys so a repeat is skipped, writes delivery_reports and message_events, and adds permanent bounces and complaints to suppression.",
          "interviewLine": "I normalise webhooks from several mail providers into one event shape with one dedupe scheme, so a retried webhook never counts twice."
        },
        {
          "id": "mod-logevents",
          "name": "KumoMTA log pipeline",
          "path": "backend/src/modules/logevents",
          "whatItDoes": "Receives the delivery log records each KumoMTA server posts and stores them, then processes them reliably in the background.",
          "whyWeBuiltIt": "These logs are the only proof of what happened to an email. If a batch were lost, a bounce could be missed and that address would be mailed again.",
          "howItWorks": "Each server posts to /ingest/kumomta/:serverId with its own token. The service stores the records in log_events, then in one transaction saves the raw batch in ingest_batches and queues a logevents.process-batch job. If that fails it answers 503 so KumoMTA sends the batch again. The job feeds suppression and message_events, and a sweep job re-queues stuck batches.",
          "interviewLine": "I made the log ingest durable: the batch and its job are saved in one transaction, and we answer 503 on failure so KumoMTA retries instead of losing a bounce."
        },
        {
          "id": "mod-webhooks",
          "name": "Outbound webhooks",
          "path": "backend/src/modules/webhooks",
          "whatItDoes": "Lets a customer register a URL and get events (such as notifications and alerts) pushed to their own system, signed so they can trust them.",
          "whyWeBuiltIt": "Customers want to react to events in their own tools. Without retries and signing, events would be lost or could be faked.",
          "howItWorks": "Endpoints are stored in WebhookEndpoint with an encrypted signing secret, and every attempt is a row in WebhookDelivery. It sends once right away, signs the body with a timestamp and HMAC, and a scheduled sweep retries failed deliveries with growing waits, five attempts in total. Target addresses are checked so they cannot point at internal hosts.",
          "interviewLine": "I built signed outbound webhooks with a delivery history, automatic retries and a manual replay button."
        }
      ]
    },
    {
      "title": "Audience, content and campaigns",
      "modules": [
        {
          "id": "mod-audience",
          "name": "Audience: contacts, lists, segments, imports",
          "path": "backend/src/modules/audience",
          "whatItDoes": "Holds the people we mail: contacts, their consent history, static lists, rule-based segments, CSV imports and address verification.",
          "whyWeBuiltIt": "You cannot send responsibly without knowing who agreed to receive mail. Without this module there is no contact record and no proof of consent.",
          "howItWorks": "Contacts live in contacts with a consent status, and every consent change is added to consent_events, which the database refuses to update. Lists use lists and list_members, segments store rules as JSON that are compiled to SQL each time, and imports run as jobs with rejected rows saved in import_rows_rejected. Erased contacts leave only a hash in contact_erasures so a later import cannot bring them back.",
          "interviewLine": "I built the audience module with an append-only consent log, so we can always show when and how a contact subscribed or unsubscribed."
        },
        {
          "id": "mod-templates",
          "name": "Email templates",
          "path": "backend/src/modules/templates",
          "whatItDoes": "Stores email templates with versions, merge tags (placeholders like the first name), content checks and test sends.",
          "whyWeBuiltIt": "Marketers need to edit and reuse emails safely. Without sanitising, a pasted template could carry scripts or break the unsubscribe link.",
          "howItWorks": "Each save adds a new row to email_template_versions and never edits an old one. Block-based content is rendered to HTML, the HTML is cleaned by an own sanitiser that removes scripts and unsafe links, a plain text version is made, and content checks are stored. Reusable blocks are kept in saved_blocks, and marketing templates always get a footer with an unsubscribe link.",
          "interviewLine": "I built versioned templates where every save is a new version, and the HTML is sanitised on the server before it is ever sent."
        },
        {
          "id": "mod-campaigns",
          "name": "Campaigns",
          "path": "backend/src/modules/campaigns",
          "whatItDoes": "Runs one-off marketing sends: draft, approval, schedule, A/B test, sending in batches and the analytics report.",
          "whyWeBuiltIt": "A campaign can go to many people, so it needs approval, pacing and the ability to pause. Without batching and safe retries a crash could send the same email twice.",
          "howItWorks": "A state machine moves the campaign from draft through pending_approval, approved, scheduled, sending and completed. The campaigns.start job snapshots recipients into campaign_recipients, and campaigns.batch jobs claim recipients with FOR UPDATE SKIP LOCKED and call SendingService.send with a key per campaign and contact. A campaigns.ab-decide job picks the A/B winner by open or click rate.",
          "interviewLine": "I built campaigns as jobs on our PostgreSQL queue, with an approval step and an idempotency key per recipient so a re-run never mails someone twice."
        },
        {
          "id": "mod-automation",
          "name": "Automation workflows",
          "path": "backend/src/modules/automation",
          "whatItDoes": "A workflow engine for email automation: a trigger starts a run, and the run walks through steps like send email, wait, if/else, add tag or call a webhook.",
          "whyWeBuiltIt": "Welcome series and follow-ups must keep running for days. With in-memory timers a server restart would lose every waiting run.",
          "howItWorks": "Workflows are saved as a graph in automation_workflows and published as fixed versions in automation_workflow_versions. Each run is a row in automation_runs and every step, delay and retry is a job on the queue, with one row per attempt in automation_step_logs. Trigger events go through an outbox table, automation_events, and the webhook step is guarded against calls to internal addresses.",
          "interviewLine": "I built a durable workflow engine where every step and delay is a row in the job queue, so a run survives a restart and stays on the version it started with."
        },
        {
          "id": "mod-sequences",
          "name": "Outreach sequences",
          "path": "backend/src/modules/sequences",
          "whatItDoes": "Multi-step one-to-one outreach: email, wait, then a follow-up, stopping when the person replies, bounces or unsubscribes.",
          "whyWeBuiltIt": "Sales outreach needs follow-ups that respect working hours and daily caps. Without stop-on-reply, people who already answered would keep getting emails.",
          "howItWorks": "Data is in sequences, sequence_enrolments, sequence_sends and sequence_send_counters. The sequences.step job walks one enrolment until it sends, waits or ends, respecting the time zone, sending window and per-sender caps. Each enrolment has a generation number so an old job does nothing, and every send goes through SendingService with a key per step.",
          "interviewLine": "I built outreach sequences with sending windows, per-sender caps and automatic stop on reply, all driven by queue jobs instead of timers."
        },
        {
          "id": "mod-testlab",
          "name": "Pre-send Test Lab",
          "path": "backend/src/modules/testlab",
          "whatItDoes": "A small toolbox to check an email before sending: expand spintax (text with alternatives), review subject and body for risky patterns, and read an Authentication-Results header.",
          "whyWeBuiltIt": "It helps a sender catch obvious problems early. It is a rule-based helper, not a real spam filter, and the code says so.",
          "howItWorks": "It is three POST routes under /test-lab that call pure functions in testlab.logic.ts. Nothing is stored, nothing is sent and no network call is made.",
          "interviewLine": "I added a stateless test lab that runs simple content and header checks, and I am clear that it flags known risk patterns and does not predict inbox placement."
        }
      ]
    },
    {
      "title": "Inbound mail and replies",
      "modules": [
        {
          "id": "mod-inbound",
          "name": "Inbound mail",
          "path": "backend/src/modules/inbound",
          "whatItDoes": "Receives incoming email, parses it safely, matches it to the message we sent and stores it as a conversation.",
          "whyWeBuiltIt": "Replies are the point of outreach. Without matching, a reply could not stop a sequence or show up next to the original email.",
          "howItWorks": "Mail comes in through POST /ingest/inbound, protected by a shared secret or an HMAC signature, or by polling connected IMAP mailboxes in inbound_mailboxes. An own MIME parser reads it, attachments are stored as metadata only, and the message is matched through In-Reply-To and References against outbound_refs. Unmatched mail goes to inbound_unrouted, and each stored message queues a replies.handle job. The README says IMAP polling was not verified against a real server.",
          "interviewLine": "I built inbound mail handling that matches a reply to the exact email we sent, using the message ids we recorded when sending."
        },
        {
          "id": "mod-replies",
          "name": "Reply classification",
          "path": "backend/src/modules/replies",
          "whatItDoes": "Labels each reply (interested, not interested, out of office, unsubscribe request, bounce-like, question and so on) and acts on the label.",
          "whyWeBuiltIt": "People should not have to read every reply to stop a sequence or honour an unsubscribe. Without it those actions would be manual and slow.",
          "howItWorks": "classifier.ts first applies fixed rules on headers and wording. An optional LLM step runs only through the shared AiService with its switches and limits, is off by default, and its answer is accepted only if it is one of the fixed labels. The replies.handle job then stops the sequence enrolment or unsubscribes the sender, and only when the reply is proven to come from that address.",
          "interviewLine": "I classify replies with rules first and an optional guarded LLM second, and the model can only ever return one label from a fixed list."
        },
        {
          "id": "mod-inbox",
          "name": "Unified Inbox API",
          "path": "backend/src/modules/inbox",
          "whatItDoes": "The API behind the shared inbox screen: list conversations, read one, assign it, label it and reply in the thread.",
          "whyWeBuiltIt": "A team needs one place to see and answer replies from all mailboxes and sequences.",
          "howItWorks": "It reads the conversation tables written by the inbound module, always filtered by the workspace from X-Workspace-Id. A reply is sent through SendingService as a transactional message with In-Reply-To and References headers so it lands in the same thread.",
          "interviewLine": "I built the unified inbox on top of the inbound tables, and replies go out through the same send pipeline as everything else."
        }
      ]
    },
    {
      "title": "Domains, DNS and authentication",
      "modules": [
        {
          "id": "mod-sending-domains",
          "name": "Workspace sending domains",
          "path": "backend/src/modules/sending-domains",
          "whatItDoes": "Lets a customer workspace prove it owns a domain before it may send mail from it.",
          "whyWeBuiltIt": "Without proof of ownership anyone could send as someone else's domain, which is spoofing and gets the whole platform blocked.",
          "howItWorks": "It creates an RSA 2048 DKIM key pair (DKIM is a signature that proves the mail really comes from the domain), stores the private key encrypted in sending_domains, and lists three TXT records to publish: DKIM, SPF and DMARC. Verify looks the records up in DNS, and the domain passes only when the DKIM public key matches. An hourly job, sending-domains.recheck, checks again, and the send pipeline refuses a From domain that is not verified.",
          "interviewLine": "I built domain verification where the DKIM public key in DNS is the ownership proof, and the send pipeline refuses unverified sender domains."
        },
        {
          "id": "mod-domains",
          "name": "Server domain inventory",
          "path": "backend/src/modules/domains",
          "whatItDoes": "The operators' view of every domain used on the KumoMTA servers, with a live DNS check and a history of past checks.",
          "whyWeBuiltIt": "Operators need to see at a glance which server domains have correct DNS. Without it broken records are found only after mail starts failing.",
          "howItWorks": "DomainsService builds the list from the customer and server records, runs read-only DNS lookups through the dns and dnsops services, and saves each run in DomainVerification. Routes also add or remove a domain on a server and assign an IP to a domain.",
          "interviewLine": "I keep a fleet-wide domain inventory with a saved history of every DNS verification run."
        },
        {
          "id": "mod-dns",
          "name": "DNS record generation and checks",
          "path": "backend/src/modules/dns",
          "whatItDoes": "Generates the DNS records a server needs and checks what is really published: MX, SPF, DKIM, DMARC, MTA-STS, TLS-RPT and BIMI.",
          "whyWeBuiltIt": "Wrong DNS is the most common reason mail lands in spam. Without checks nobody knows which record is missing or wrong.",
          "howItWorks": "dns.service.ts builds the records for a server, such as A, PTR, SPF, DKIM and DMARC. dns-check.service.ts runs the lookups, keeps the raw answer, the resolver used and the time, and saves the history in dns_check_runs. The MTA-STS policy file is fetched with a guarded HTTPS call that cannot be pointed at internal addresses.",
          "interviewLine": "I wrote the DNS checks as pure parsers with stored raw answers, so every verdict can be traced back to what the resolver actually returned."
        },
        {
          "id": "mod-dnsops",
          "name": "DNS publishing",
          "path": "backend/src/modules/dnsops",
          "whatItDoes": "Publishes the generated DNS records to a DNS provider, and reverse DNS (PTR) records to IP providers.",
          "whyWeBuiltIt": "Typing dozens of records by hand is slow and full of mistakes. Publishing through the provider API makes server setup repeatable.",
          "howItWorks": "DnsOpsService has real API calls for Cloudflare, GoDaddy and Hostinger, and OVHcloud and IPXO for PTR. For other registrars it returns a manual list to copy. It is a dry run by default, compares with the records already in the zone to decide create, update or unchanged, and sends credentials only to a fixed list of provider hosts.",
          "interviewLine": "I automated DNS publishing for a few providers and made it idempotent, so running publish twice never creates duplicate records."
        },
        {
          "id": "mod-dkim",
          "name": "DKIM key provisioning",
          "path": "backend/src/modules/dkim",
          "whatItDoes": "Creates the DKIM signing keys for a server's domains on the KumoMTA server itself and brings back only the public keys.",
          "whyWeBuiltIt": "KumoMTA cannot sign mail without keys, and unsigned mail is often rejected. Keeping the private key on the server means it never travels.",
          "howItWorks": "DkimService runs a validated script over SSH that creates a 2048-bit RSA key for each signing domain, owned by the kumod user. It reads back the public keys and stores them on the server record for the DNS record. Existing keys are never replaced here; rotation is a separate step in the infrastructure module.",
          "interviewLine": "I provision DKIM keys directly on the mail server so the private key never leaves it, and only the public key is stored for DNS."
        }
      ]
    },
    {
      "title": "Servers and KumoMTA infrastructure",
      "modules": [
        {
          "id": "mod-customers",
          "name": "Customers and server registry",
          "path": "backend/src/modules/customers",
          "whatItDoes": "The registry of server owners and their KumoMTA servers, IPs and domains, plus the actions to add, update, back up, revert or delete a server.",
          "whyWeBuiltIt": "Every other infrastructure feature needs to know which servers exist and how to reach them. Without the registry there is nothing to deploy to.",
          "howItWorks": "It uses the Customer and ServerEntity entities, with IPs attached to servers. SSH credentials are stored encrypted with CryptoService, a new server can be probed over SSH first, and a backup snapshot is taken before a server is deleted. Changes are written to the audit log.",
          "interviewLine": "I built the server registry that holds each KumoMTA server, its IPs and its encrypted SSH credentials."
        },
        {
          "id": "mod-servers",
          "name": "Server preview and connection test",
          "path": "backend/src/modules/servers",
          "whatItDoes": "Per-server helper routes: preview the generated config files, show the DNS records, test the SSH connection and sync with the live server.",
          "whyWeBuiltIt": "Operators want to see what will be deployed and whether the server is reachable before they change anything.",
          "howItWorks": "ServersService calls the generator for the file preview with secret values hidden, DnsService for the records, SshService for a structured connection test and SyncService for the sync. It has no tables of its own.",
          "interviewLine": "I added a preview and connection test so an operator can see the exact config and confirm SSH works before any deploy."
        },
        {
          "id": "mod-sync",
          "name": "Server sync",
          "path": "backend/src/modules/sync",
          "whatItDoes": "Reads the live configuration from a KumoMTA server and rebuilds the IP list from it, so it can be compared with what the registry holds.",
          "whyWeBuiltIt": "A server may have been changed by hand. Without a sync the registry and the real server slowly drift apart.",
          "howItWorks": "It is one file, sync.service.ts, with no module or controller of its own; the servers module uses it. It connects through SshService with the same host key check as every other call, reads the live config and returns a diff. It was ported from an earlier Python tool.",
          "interviewLine": "I wrote a sync service that reads the live server over SSH and shows the difference from our records."
        },
        {
          "id": "mod-discovery",
          "name": "Server discovery",
          "path": "backend/src/modules/discovery",
          "whatItDoes": "A read-only scan of a server: system details, IPs, KumoMTA version, listeners, config files, queues and logs.",
          "whyWeBuiltIt": "When taking over an existing mail server you need to know what is on it before touching it.",
          "howItWorks": "DiscoveryService runs one fixed batch of allowed commands over SSH, with no user input placed in the shell, and parses the marked sections of the output. The result is saved in ServerDiscovery and compared with the registry as a report only. It never changes the server and never returns secret file contents.",
          "interviewLine": "I built a read-only discovery scan that uses one fixed command batch, so onboarding a server can never change it by accident."
        },
        {
          "id": "mod-generators",
          "name": "KumoMTA config generator",
          "path": "backend/src/modules/generators",
          "whatItDoes": "Turns a server profile into the KumoMTA policy files: init.lua, sources, listeners, pools, DKIM data, shaping and the log hook.",
          "whyWeBuiltIt": "KumoMTA is configured by code and TOML files. Writing them by hand for many IPs is slow and easy to get wrong.",
          "howItWorks": "generator.service.ts is a plain service with no routes or tables. It takes the server, its IPs, managed resources, relay channels, quarantined IPs and throttle rules and returns the file contents, escaping every value. The generated policy also asks Mobius for a workspace's DKIM key and falls back to the server keys if that lookup fails.",
          "interviewLine": "I wrote the generator that builds all KumoMTA policy files from our database records, so server config is reproducible instead of hand-edited."
        },
        {
          "id": "mod-config",
          "name": "Config Studio",
          "path": "backend/src/modules/config",
          "whatItDoes": "A remote file editor for a server's KumoMTA config: list, read, edit, validate, diff, save drafts and back up.",
          "whyWeBuiltIt": "Operators sometimes need to change one file directly. Without validation and a diff a typo could stop the mail server.",
          "howItWorks": "It reads and writes files over SSH under a fixed policy folder with a path check that blocks anything but a plain file name. ConfigDiffService computes a real line diff, ConfigValidationService checks the content, drafts are saved in ConfigVersion and backups in ConfigBackup, and a per-server lock stops two people editing at once.",
          "interviewLine": "I built a config editor with validation, a real line-by-line diff and saved drafts, so a manual change is reviewed before it reaches the server."
        },
        {
          "id": "mod-deploy",
          "name": "Generated deploy pipeline",
          "path": "backend/src/modules/deploy",
          "whatItDoes": "Pushes the generated configuration to a KumoMTA server in safe stages, with a rollback if anything fails.",
          "whyWeBuiltIt": "A bad config on a mail server stops all mail. A staged deploy means a broken config never reaches the live folder.",
          "howItWorks": "DeployService generates the files, validates them locally, makes and verifies a backup, uploads to a staging folder, runs kumod --validate there, swaps the files in, validates again, restarts and verifies the service, or rolls back. Each run is saved as a Deployment with DeploymentStep rows. Since the infrastructure module was added, direct deploy routes answer 409 and a deploy must go through an approved deployment request; writing to a real server is marked as not yet verified live.",
          "interviewLine": "I built a staged deploy: validate, back up, upload to staging, validate on the server, switch, verify, and roll back automatically on failure."
        },
        {
          "id": "mod-deployments",
          "name": "Draft deployments and history",
          "path": "backend/src/modules/deployments",
          "whatItDoes": "Deploys a single edited config file from a saved draft, and keeps the history of all deployments with their steps.",
          "whyWeBuiltIt": "A one-file change should not need a full regenerate. The history answers who changed what and when, and allows a rollback.",
          "howItWorks": "DeploymentsService validates the draft, backs up the current remote file, uploads and checks the content, validates on the server, reloads only when needed and runs a health check. It uses the Deployment, DeploymentStep and ConfigVersion entities. Running or rolling back now goes through infrastructure deployment requests, and the old direct routes answer 409.",
          "interviewLine": "I keep a step-by-step record of every deployment, so any change to a mail server can be traced and rolled back."
        },
        {
          "id": "mod-backup",
          "name": "Config backups",
          "path": "backend/src/modules/backup",
          "whatItDoes": "Keeps timestamped snapshots of a server's generated config so an earlier version can be restored.",
          "whyWeBuiltIt": "If a deploy goes wrong you need a known good copy. Without backups a revert would mean rebuilding the config from memory.",
          "howItWorks": "BackupService writes snapshots to a local backups folder on disk, not to the database. Files that can hold SMTP passwords are stored encrypted, the API view hides secrets, and it refuses to delete the last remaining snapshot. A path check stops a snapshot id from escaping the server's folder.",
          "interviewLine": "I snapshot the config on every create, edit and deploy, encrypted on disk, and the service never lets you delete the last restore point."
        },
        {
          "id": "mod-infrastructure",
          "name": "Infrastructure control plane",
          "path": "backend/src/modules/infrastructure",
          "whatItDoes": "The installation-level tools for KumoMTA: install and upgrade wizard, deployment requests with approval, drift detection, IP ownership lookup, throttle rules, DKIM rotation and the monitor.",
          "whyWeBuiltIt": "Changes to mail servers are risky, so they need one approved path. Without it people would deploy in different ways and nobody could tell what changed.",
          "howItWorks": "Every change is a deployment request that a Super Admin approves; then the service generates the policy, validates, backs up, switches and verifies. The install wizard builds a step plan and runs a preflight over SSH, drift compares generated files with the live ones, and IP ownership uses public RDAP. Tables come from the Infrastructure migration. The README marks read-only checks as verified on a test server and everything that writes to a real server as not yet verified live.",
          "interviewLine": "I designed one approval-based deployment pipeline for all server changes, plus drift detection that shows when a server no longer matches what we generated."
        },
        {
          "id": "mod-resources",
          "name": "Managed KumoMTA resources",
          "path": "backend/src/modules/resources",
          "whatItDoes": "Create, edit and delete the building blocks on a server: listeners, IP pools, streams and SMTP users.",
          "whyWeBuiltIt": "Operators need to shape how a server sends without editing files. Dependency checks stop them deleting something still in use.",
          "howItWorks": "ResourcesService is CRUD over the MtaListener, MtaPool, MtaStream and MtaSmtpUser entities. A change only updates the database; KumoMTA changes at the next confirmed deploy, which refuses to run while there are resource errors. A generated SMTP password is shown once and every change is audited.",
          "interviewLine": "I built managed resources where edits stay in the database until the next confirmed deploy, so nothing changes on a live server by surprise."
        },
        {
          "id": "mod-queue",
          "name": "Queue control",
          "path": "backend/src/modules/queue",
          "whatItDoes": "Shows the live mail queue on a KumoMTA server and lets an operator suspend, resume, bounce or flush queued mail, and set throttles.",
          "whyWeBuiltIt": "When a mailbox provider starts deferring mail an operator must be able to pause or slow down quickly. Without it the only option is to log in to the server.",
          "howItWorks": "QueueService runs KumoMTA's kcli tool over SSH. The command console accepts only a fixed list of subcommands and rebuilds the command line from checked values, so typed text never reaches the shell as typed. ThrottlesService writes shaping_custom.toml to the server without a restart, and every action is audited.",
          "interviewLine": "I built queue controls on top of kcli with a strict command allow-list, so operators can suspend or flush mail without shell access."
        }
      ]
    },
    {
      "title": "Deliverability and reputation",
      "modules": [
        {
          "id": "mod-deliverability",
          "name": "Deliverability centre",
          "path": "backend/src/modules/deliverability",
          "whatItDoes": "Measures whether mail reaches the inbox: seed mailbox tests, inbox placement results, a Health Center, recommendations, DMARC report parsing and compliance checks.",
          "whyWeBuiltIt": "Accepted by the server does not mean it reached the inbox. Without real measurement a sender only learns about spam-folder problems when results drop.",
          "howItWorks": "A placement test sends to seed mailboxes (test inboxes we control) and reads them back over IMAP or the Gmail API to see inbox, promotions or spam. Data is in seed_groups, seed_mailboxes, placement_tests, placement_results, dmarc_reports and dmarc_records, accessed with parameterised SQL. A value that was not measured is null and shown as a dash, never zero. Reading real seed mailboxes is listed as pending live verification.",
          "interviewLine": "I built inbox placement testing that only reports what was actually found in a seed mailbox, and never guesses placement from SMTP acceptance."
        },
        {
          "id": "mod-warmup",
          "name": "IP and domain warmup",
          "path": "backend/src/modules/warmup",
          "whatItDoes": "Plans how a new IP or domain slowly increases its daily volume, with a separate ramp per mailbox provider.",
          "whyWeBuiltIt": "A new IP that suddenly sends a lot looks like spam. Without warmup the provider throttles or blocks it.",
          "howItWorks": "WarmupService returns a fixed day-by-day schedule. Warmup campaigns use the WarmupCampaign entity and change KumoMTA shaping only through a confirmed deploy. Warmup plans, stored in warmup_plans and warmup_plan_events, read signals from message_events and log_events, and volume only goes up when a person approves; automatic actions can only hold or step down.",
          "interviewLine": "I built warmup so volume only rises with a person's approval, while the system itself may only hold or reduce it when signals turn bad."
        },
        {
          "id": "mod-reputation",
          "name": "Reputation guard",
          "path": "backend/src/modules/reputation",
          "whatItDoes": "Protects sender reputation: quarantines an IP that is doing badly, puts a hold on a sending domain, and pulls data from Google Postmaster Tools and Microsoft SNDS.",
          "whyWeBuiltIt": "One bad IP or domain can pull down everything sharing a pool. Without an automatic brake the damage grows until someone notices.",
          "howItWorks": "ReputationGuardService works like a circuit breaker using the IpQuarantine and ReputationSignal entities and log_events; quarantined IPs are left out of shared pools at the next config apply. DomainReputationService records holds in domain_reputation_holds that the send pipeline reads. ReputationFeedsService stores encrypted credentials in ReputationFeed and pulls readings on a schedule. A person releases a quarantine or hold.",
          "interviewLine": "I built a circuit breaker for IPs and domains: when bounce or block signals cross a limit it pauses that sender and a person decides when to release it."
        },
        {
          "id": "mod-diagnostics",
          "name": "Blocklist and DNS diagnostics",
          "path": "backend/src/modules/diagnostics",
          "whatItDoes": "Checks whether an IP or domain is on public blocklists and whether forward and reverse DNS match.",
          "whyWeBuiltIt": "A blocklisted IP gets its mail rejected. Without checks an operator learns it from bounces, days later.",
          "howItWorks": "DiagnosticsService queries a list of DNS blocklist zones from dnsbl-zones.ts and classifies each answer as listed, clean or error, treating a refused query as inconclusive and not clean. It also runs FCrDNS, the check that the hostname points to the IP and the IP points back. ReputationService saves results in ReputationCheck for history.",
          "interviewLine": "I wrote blocklist checks that separate listed, clean and inconclusive, because a refused DNS query should never be reported as clean."
        },
        {
          "id": "mod-placement",
          "name": "Quick placement test (console)",
          "path": "backend/src/modules/placement",
          "whatItDoes": "The older, simpler placement test for operators: send a test message to every seed mailbox and report where it landed.",
          "whyWeBuiltIt": "It gives a fast check of one server. The fuller, workspace-level version lives in the deliverability module.",
          "howItWorks": "PlacementService checks SPF, DKIM and DMARC for the From domain, sends to each seed through the SMTP test service with a unique token, then polls the seed mailboxes over IMAP through SeedsService. It keeps smtp_accepted, inbox, spam and not_found as separate facts and stores nothing itself.",
          "interviewLine": "I built a quick placement test that tags each message with a unique token and then looks for it in the inbox and spam folders over IMAP."
        },
        {
          "id": "mod-seeds",
          "name": "Seed mailboxes (console)",
          "path": "backend/src/modules/seeds",
          "whatItDoes": "Stores the operators' seed mailboxes, the test inboxes used for placement tests, and logs in to them over IMAP.",
          "whyWeBuiltIt": "Placement tests need real inboxes to read. Without stored seed accounts every test would mean typing passwords again.",
          "howItWorks": "SeedsService keeps accounts in SeedAccount with the app password encrypted through CryptoService, and never returns the password. Before each connection it checks that the host is a mail port and not an internal address, then uses imapflow to log in and search INBOX and the Junk folder for a token.",
          "interviewLine": "I store seed mailbox passwords encrypted and check the IMAP host before every connection, so the feature cannot be used to reach internal systems."
        },
        {
          "id": "mod-smtptest",
          "name": "SMTP test tool",
          "path": "backend/src/modules/smtptest",
          "whatItDoes": "A live SMTP diagnostic: connect to a server, run EHLO, STARTTLS and AUTH, optionally send a test message, and return the full transcript.",
          "whyWeBuiltIt": "When mail will not send you need to see the exact SMTP conversation. Without the tool operators fall back to telnet.",
          "howItWorks": "SmtpTestService opens a socket, speaks SMTP step by step and records each reply. The destination is checked first, mail ports only and no private addresses, and addresses with line breaks are refused so nobody can inject extra commands. It is refused in demo mode.",
          "interviewLine": "I wrote an SMTP test tool that returns the full transcript and has guards so it cannot be pointed at internal hosts."
        },
        {
          "id": "mod-intelligence",
          "name": "AI Email Intelligence",
          "path": "backend/src/modules/intelligence",
          "whatItDoes": "An advisory layer: it watches official sender-rule sources, keeps a knowledge base, creates insights from the workspace's own numbers, checks content, and answers questions (Ask Mobius).",
          "whyWeBuiltIt": "Sender rules change and the data is hard to read. This turns it into suggestions, while never changing sending by itself.",
          "howItWorks": "Tables come from the Intelligence migration, for example intel_ai_usage for metering. Every insight must carry evidence or it is refused. Model calls go through AiService with a fixed system prompt, customer data wrapped as untrusted, JSON validated against a schema, and daily limits. AI is off by default with MOBIUS_AI_ENABLED, and without it the module falls back to rules. A real provider call is listed as pending live verification.",
          "interviewLine": "I built the AI layer as advisory only: every insight needs evidence, the model output is validated as untrusted text, and it can never change sending on its own."
        }
      ]
    },
    {
      "title": "Accounts, billing and security",
      "modules": [
        {
          "id": "mod-identity",
          "name": "Identity and access",
          "path": "backend/src/modules/identity",
          "whatItDoes": "Users, organizations, workspaces, roles and permissions, sign-in with optional two-factor codes, workspace API keys and password reset.",
          "whyWeBuiltIt": "It is the base of a multi-tenant product (many customers in one install). Without it there is no login and no wall between one customer's data and another's.",
          "howItWorks": "Tables include mobius_users, organizations, workspaces, workspace_members, roles, role_permissions and sessions. Login returns a short-lived access token plus a rotating refresh cookie with reuse detection. MobiusAuthGuard and PermissionGuard protect /api/v1, every route must declare a permission or be marked public, and the API refuses to start otherwise. The workspace comes from the X-Workspace-Id header and is checked against the membership.",
          "interviewLine": "I built default-deny access control: every API route must declare its permission, and the server will not boot if one is missing."
        },
        {
          "id": "mod-auth",
          "name": "Console route guards",
          "path": "backend/src/modules/auth",
          "whatItDoes": "The guards for the older operator (console) routes. It has no login screens of its own any more.",
          "whyWeBuiltIt": "The console routes were written before the unified identity. This lets them accept the same sign-in instead of keeping a second login system.",
          "howItWorks": "GlobalAuthGuard accepts a kmta_ API key or a unified access token checked by UnifiedConsoleAuthService. That service verifies the token, the user and the session, then gives a console role of viewer, operator or admin based on Super Admin status or membership of the operations workspace. RolesGuard enforces the role, and session-watch.ts re-checks long-lived streams.",
          "interviewLine": "I bridged the old console routes onto the new identity, so there is one sign-in and the old role checks still work."
        },
        {
          "id": "mod-apikeys",
          "name": "Console API keys",
          "path": "backend/src/modules/apikeys",
          "whatItDoes": "Admin-only management of the kmta_ API keys used by scripts that call the console routes.",
          "whyWeBuiltIt": "Automation needs a credential that is not a person's password and can be revoked.",
          "howItWorks": "ApiKeysService stores only a hash in the ApiKey entity and returns the raw key once at creation. It rejects unknown, revoked and expired keys, updates the last-used time, and writes only the key prefix to the audit log.",
          "interviewLine": "I store API keys as hashes and show the raw key exactly once, so a database leak does not leak working keys."
        },
        {
          "id": "mod-audit",
          "name": "Audit log",
          "path": "backend/src/modules/audit",
          "whatItDoes": "Records who did what and when for administrative and security-relevant actions.",
          "whyWeBuiltIt": "When something goes wrong on a mail server or in an account you need to know who changed it. Many customers also expect an audit trail.",
          "howItWorks": "AuditService.record writes a row to the AuditLog entity and never throws, so auditing cannot break the request it belongs to. Entries hold no secrets. One GET /audit route lists the trail.",
          "interviewLine": "I made audit logging a service that never throws, so a logging failure can never break the user's action."
        },
        {
          "id": "mod-billing",
          "name": "Billing and plans",
          "path": "backend/src/modules/billing",
          "whatItDoes": "Plans and limits, one subscription per organization, usage against the plan, Stripe checkout and customer portal, invoices and dedicated IP allocation.",
          "whyWeBuiltIt": "A hosted email product needs to charge customers and cap usage by plan.",
          "howItWorks": "It uses raw SQL tables from the BillingAbuse migration, such as billing_plans, and reads usage from usage_counters. A small state machine handles subscription status, and Stripe webhooks are verified by signature and processed idempotently, meaning the same event twice changes nothing. The monthly limit check is imported by the send pipeline but only runs when MOBIUS_BILLING_ENFORCE is on. It was tested against a local fake Stripe server; real Stripe is not yet verified.",
          "interviewLine": "I built billing around a subscription state machine and idempotent Stripe webhooks, and I am open that it has only been tested against a fake Stripe server so far."
        },
        {
          "id": "mod-abuse",
          "name": "Abuse management",
          "path": "backend/src/modules/abuse",
          "whatItDoes": "Finds and handles workspaces that send bad mail: cases, evidence, decisions, send pauses and one appeal per case.",
          "whyWeBuiltIt": "One abusive sender can get shared IPs blocked for every customer. Without a process there is no fair, recorded way to pause someone.",
          "howItWorks": "A scheduled job, abuse.signal-scan, computes complaint rate, bounce rate, volume spikes and blocklist listings per workspace from message_events, messages and reputation_checks. It opens rows in abuse_cases with evidence in abuse_evidence, and decisions go to abuse_actions and abuse_send_pauses, which the send pipeline checks. By default a person decides; automatic pause needs a switch and a critical signal.",
          "interviewLine": "I built abuse cases with stored evidence and a written reason for every decision, and a pause there stops mail right in the send pipeline."
        },
        {
          "id": "mod-admin",
          "name": "Super Admin system",
          "path": "backend/src/modules/admin",
          "whatItDoes": "System-wide screens for the Super Admin: installation counts, which integrations are configured, system health, and suspend or reactivate a workspace.",
          "whyWeBuiltIt": "The person running the installation needs one overview and a way to stop a workspace quickly.",
          "howItWorks": "AdminSystemService runs read queries over the installation's tables and returns null, not zero, when a table cannot be read. The integrations view lists only environment variable names and true or false, never values. Suspending a workspace needs a reason and writes an audit row; the send pipeline already refuses non-active workspaces.",
          "interviewLine": "I built the Super Admin overview so it reports only what it can really read and never shows a secret value, only whether a setting exists."
        },
        {
          "id": "mod-demo",
          "name": "Public demo mode",
          "path": "backend/src/modules/demo",
          "whatItDoes": "Powers the public showcase: a one-click demo login into a read-only sample workspace with seeded data.",
          "whyWeBuiltIt": "It lets someone explore the product without an account, while making sure a public demo can never send real mail.",
          "howItWorks": "With DEMO_MODE on, POST /api/v1/demo/login signs the visitor in as the seeded demo user, which is read-only on every route. demo-seed.ts writes sample contacts, campaigns, events, domains and warmup data, at start and daily when DEMO_AUTO_SEED is on. In demo mode every message goes to the sink adapter, so nothing leaves the installation. All the numbers in the demo are sample data.",
          "interviewLine": "I added a demo mode where the account is read-only and every email is swallowed by a sink adapter, so a public demo cannot be abused to send mail."
        }
      ]
    },
    {
      "title": "Observability and operations",
      "modules": [
        {
          "id": "mod-jobs",
          "name": "Job queue and scheduler",
          "path": "backend/src/modules/jobs",
          "whatItDoes": "The background work system: a job queue, workers and a scheduler for recurring tasks, all stored in PostgreSQL.",
          "whyWeBuiltIt": "Sending, imports and scans must not run inside a web request and must survive a crash. Using PostgreSQL avoids running Redis as well.",
          "howItWorks": "Producers insert into the jobs table with an idempotency key so the same job is not added twice. Workers claim rows with FOR UPDATE SKIP LOCKED and a lease, send heartbeats, retry with backoff and move a job to dead letters after the maximum attempts, with history in job_runs. Recurring work is in scheduled_tasks. A job can be inserted inside the caller's transaction so it never runs before its data is committed.",
          "interviewLine": "I built the job queue on PostgreSQL with SKIP LOCKED and leases, so several workers can run safely and no Redis is needed."
        },
        {
          "id": "mod-health",
          "name": "Health checks",
          "path": "backend/src/modules/health",
          "whatItDoes": "Two public endpoints: a simple liveness check and a deeper readiness check.",
          "whyWeBuiltIt": "Load balancers and uptime monitors need to know if the service is alive. Without them a broken instance keeps getting traffic.",
          "howItWorks": "GET /health always answers 200 with whether the database responds. GET /api/v1/health checks the database, migrations, the job queue and whether workers look active, and returns ok, degraded or down. Because it is public it returns only states and counts, and the result is cached for a few seconds.",
          "interviewLine": "I split health into a cheap liveness probe and a deeper readiness check that also notices when the job workers have stopped."
        },
        {
          "id": "mod-metrics",
          "name": "Server metrics",
          "path": "backend/src/modules/metrics",
          "whatItDoes": "Reads live numbers from a KumoMTA server: queue size, delivery counters, CPU, memory, disk and service status.",
          "whyWeBuiltIt": "Operators need to see if a mail server is healthy right now. These readings also feed the alert rules.",
          "howItWorks": "MetricsService opens one SSH session, runs curl against KumoMTA's local /metrics endpoint plus system commands, and parses the result. It caches per server so many open dashboards cause one read per interval, and it reads only the right metric series to avoid double counting. Nothing is stored; the last reading is kept in memory.",
          "interviewLine": "I read KumoMTA metrics over a single SSH round trip and cache them per server, so ten open dashboards do not mean ten SSH sessions."
        },
        {
          "id": "mod-monitoring",
          "name": "Monitoring and alerts",
          "path": "backend/src/modules/monitoring",
          "whatItDoes": "Live log and queue streams from a server, SMTP traces, and alert rules that notify people when something goes wrong.",
          "whyWeBuiltIt": "Problems such as a full queue or a stopped service must reach someone even when no dashboard is open.",
          "howItWorks": "Alert rules are stored in AlertRule. A scheduled task, monitoring.alert-evaluation, reads server health over SSH and the last 15 minutes of log_events, evaluates the rules and sends notifications with a cooldown per rule. LiveStreamService limits long-lived SSH streams to one connection each with a maximum duration.",
          "interviewLine": "I built alert rules that run in the background on the job queue, so alerts fire even when nobody is looking at a dashboard."
        },
        {
          "id": "mod-logs",
          "name": "Server log reports",
          "path": "backend/src/modules/logs",
          "whatItDoes": "Reads KumoMTA's own log files on the server and counts deliveries, bounces and so on per day.",
          "whyWeBuiltIt": "It gives a delivery report straight from the server, which is useful before the log hook is set up or to cross-check it.",
          "howItWorks": "LogsService runs a remote script over SSH that unpacks plain, gzip and zstd log files and counts record types per day with plain awk. Node then turns the day numbers into dates for the chosen time zone. It stores nothing.",
          "interviewLine": "I wrote a log reader that totals KumoMTA's compressed log files on the server over SSH, using only tools every server already has."
        },
        {
          "id": "mod-overview",
          "name": "Operations overview",
          "path": "backend/src/modules/overview",
          "whatItDoes": "The data behind the operators' dashboard: server health, 24-hour delivery numbers, per-minute throughput and a table of delivery by mailbox provider.",
          "whyWeBuiltIt": "People need one screen that says whether mail is flowing. Building it from stored data keeps it fast.",
          "howItWorks": "OverviewService and TelemetryService read log_events, delivery_stats_daily, reputation_checks, domain_verifications and the last in-memory metric reads. It opens no SSH session itself and says no data instead of showing zero.",
          "interviewLine": "I built the overview only from data we already hold, and when there is no data it says so and does not show a zero."
        },
        {
          "id": "mod-notifications",
          "name": "In-app notifications",
          "path": "backend/src/modules/notifications",
          "whatItDoes": "The notification inbox inside the app: list, unread count, mark read and delete.",
          "whyWeBuiltIt": "Alerts, deployments and abuse cases need a place to tell people something happened.",
          "howItWorks": "NotificationsService stores rows in the Notification entity, either for one user or as a broadcast to everyone. Creating a notification never throws, and each one is also mirrored to subscribed webhook endpoints through the webhooks module.",
          "interviewLine": "I built notifications so that creating one can never fail the action that triggered it, and each one can also go out as a webhook."
        },
        {
          "id": "mod-search",
          "name": "Global search",
          "path": "backend/src/modules/search",
          "whatItDoes": "One search box across servers, IPs, domains, deployments, config drafts and, for admins, users, API keys and the audit log.",
          "whyWeBuiltIt": "Operators need to find a server or domain quickly without opening every screen.",
          "howItWorks": "SearchService loads the small tables and filters them in memory, or uses parameterised finds, so typed text is never joined into SQL. Results are limited by the caller's role.",
          "interviewLine": "I added a role-aware global search that never builds SQL from what the user typed."
        }
      ]
    },
    {
      "title": "Integrations and frontend",
      "modules": [
        {
          "id": "int-mail-providers",
          "name": "Mail provider adapters",
          "path": "backend/src/integrations/mail-providers",
          "whatItDoes": "The adapters that actually hand a message to the outside world: KumoMTA HTTP inject, generic SMTP relay, SendGrid, Brevo, Resend, SparkPost and a sink that sends nothing.",
          "whyWeBuiltIt": "Putting each vendor behind one interface means changing or adding a provider touches only the adapter, not the send pipeline.",
          "howItWorks": "Every adapter implements ProviderAdapter and gets a message that is already validated and composed. KumoMtaInjectAdapter posts to /api/inject/v1 with X-Mobius headers, the HTTP adapters call each vendor's API with fetch, and SmtpRelayAdapter uses nodemailer. Only Resend supports a real idempotency key; the code notes the others can send twice on a blind retry, so the default is at most once. The adapters are unit tested but not yet verified against live accounts.",
          "interviewLine": "I put every mail provider behind one adapter interface and wrote down which ones are truly idempotent, so retries never silently send duplicates."
        },
        {
          "id": "int-ssh",
          "name": "SSH access",
          "path": "backend/src/integrations/ssh",
          "whatItDoes": "The one place the backend opens SSH connections to mail servers.",
          "whyWeBuiltIt": "Many modules need SSH, including deploy, queue, metrics and logs. One shared service means one set of security rules and one timeout policy.",
          "howItWorks": "SshService uses node-ssh with a key, password or passphrase, runs commands with a hard timeout and returns a failure as a result and not as a crash. HostKeyService pins the server's host key on first connection in the server record and refuses a different key later. Commands and their output are not logged because they can hold secrets.",
          "interviewLine": "I centralised SSH in one service with host key pinning and hard timeouts, so a slow or swapped server cannot hang or fool the app."
        },
        {
          "id": "int-stripe",
          "name": "Stripe adapter",
          "path": "backend/src/integrations/stripe",
          "whatItDoes": "The payment provider behind an interface: create a checkout session, open the customer portal, and verify webhook signatures.",
          "whyWeBuiltIt": "Billing code should not depend on one vendor's SDK. An interface also lets tests run against a fake server.",
          "howItWorks": "StripeHttpProvider calls the Stripe REST API with fetch and form-encoded bodies. verifyStripeSignature checks the Stripe-Signature header over the raw body with HMAC-SHA256, a constant-time compare and a five-minute window. The file states it is not verified against real Stripe, only a local fake server.",
          "interviewLine": "I wrapped Stripe behind a small interface and verify every webhook signature on the raw body before trusting it."
        },
        {
          "id": "int-llm",
          "name": "LLM adapters",
          "path": "backend/src/integrations/llm",
          "whatItDoes": "One interface for AI model providers, with an Anthropic adapter and an OpenAI adapter.",
          "whyWeBuiltIt": "Features should not import a vendor SDK directly. With an interface the model or vendor can change in one file.",
          "howItWorks": "ai-provider.ts defines AiProviderAdapter.complete. AnthropicAdapter calls the Messages API and OpenAiAdapter calls Chat Completions, both over plain HTTPS with limited retries and backoff, and no tools are ever sent. The adapter is chosen from the environment or is null. A real provider call is marked as pending live verification.",
          "interviewLine": "I kept the LLM behind one small adapter interface, so swapping model or vendor does not touch the features that use it."
        },
        {
          "id": "int-legacy-bridge",
          "name": "Legacy bridge",
          "path": "backend/src/integrations/legacy-bridge",
          "whatItDoes": "Loads the former Express platform (legacy-backend) inside the NestJS process and serves it under /legacy until its features are rebuilt.",
          "whyWeBuiltIt": "It let the old and new systems run as one product during the migration, instead of a risky big-bang rewrite.",
          "howItWorks": "It dynamically imports the old Express app and mounts it on the same port. A guard adds security headers, a unified access token is translated into a session the old platform understands, and the old send paths call the new send pipeline through a global hook. It is controlled by MOBIUS_LEGACY_MODE and is meant to be deleted once the legacy features are ported.",
          "interviewLine": "I ran the old Express platform inside the new NestJS process behind a bridge, so we could move features over one by one without two logins."
        },
        {
          "id": "app-frontend",
          "name": "Frontend app",
          "path": "frontend",
          "whatItDoes": "The single web UI, built with React, Vite and Ant Design. The unified shell is in src/mobius: one sign-in, one sidebar, a workspace switcher, all screens, and the built-in /docs portal.",
          "whyWeBuiltIt": "Users need one place to do everything. Before this there were separate UIs for the console and the old platform.",
          "howItWorks": "main.tsx loads App and MobiusRoot, which holds the session and the selected workspace. Screens are lazy-loaded from routes/router.tsx and listed in layout/navigation.ts. The HTTP client in src/mobius/http.ts keeps the access token in memory, refreshes once on a 401 and sends the X-Workspace-Id header. Permissions in the UI only hide things; the backend enforces them. The folders beside src/mobius are older screens that still call the /legacy API.",
          "interviewLine": "I built one React shell with lazy-loaded screens, where the UI only hides what you cannot use and the backend does the real permission checks."
        }
      ]
    }
  ]
};
