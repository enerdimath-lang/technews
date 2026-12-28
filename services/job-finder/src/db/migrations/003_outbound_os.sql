-- Outbound, Learning & Job OS.
-- Applied on every startup by src/outbound/index.ts (and by
-- `npm run db:migrate:outbound`). Additive and idempotent: it only creates its
-- own tables and never touches jobs, applications or tracked_companies.

CREATE TABLE IF NOT EXISTS companies (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  domain           TEXT NOT NULL UNIQUE,
  headcount_range  TEXT,                 -- NULL = unknown (GitHub/HN don't report it)
  headcount_fit    BOOLEAN,              -- overlaps 10-25; NULL = unknown
  industry_niche   TEXT,
  tech_stack_tags  JSONB NOT NULL DEFAULT '[]'::jsonb,
  source           TEXT NOT NULL CHECK (source IN
                     ('GitHub_API','HackerNews_API','ProductHunt_RSS','Apollo_CSV','Wellfound_CSV','YC_CSV','Manual')),
  source_url       TEXT,
  buying_signal    TEXT CHECK (buying_signal IN
                     ('Missing_DMARC','No_SPF','Recent_Launch','Hiring_Infra','Agency_Partner')),
  website_summary  TEXT,
  mx_provider      TEXT,
  has_mx           BOOLEAN,              -- NULL = lookup failed, not "missing"
  has_spf          BOOLEAN,
  dmarc_policy     TEXT CHECK (dmarc_policy IN ('none','quarantine','reject','missing')),
  dns_audit_hook   TEXT,
  audited_at       TIMESTAMPTZ,
  status           TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN
                     ('NEW','AUDITED','QUEUED','OUTREACH_ACTIVE','REPLIED','INTERVIEW','ARCHIVED')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_companies_status  ON companies(status);
CREATE INDEX IF NOT EXISTS idx_companies_signal  ON companies(buying_signal);
CREATE INDEX IF NOT EXISTS idx_companies_created ON companies(created_at DESC);

CREATE TABLE IF NOT EXISTS contacts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  full_name         TEXT,
  handle            TEXT,                -- GitHub / HN username when no real name is known
  profile_url       TEXT,
  role_title        TEXT,
  email             TEXT,
  email_source      TEXT CHECK (email_source IN ('imported','manual','guessed')),
  email_verified    BOOLEAN NOT NULL DEFAULT FALSE,  -- domain accepts mail (MX), not mailbox proof
  linkedin_url      TEXT,
  timezone          TEXT,
  ai_email_subject  TEXT,
  ai_email_body     TEXT,
  ai_linkedin_note  TEXT CHECK (char_length(ai_linkedin_note) <= 280),
  ai_followup_dm    TEXT,
  pitch_source      TEXT,                -- 'openai' | 'gemini' | 'template' | 'edited'
  outreach_stage    TEXT NOT NULL DEFAULT 'NEW' CHECK (outreach_stage IN
                      ('NEW','EMAIL_QUEUED','EMAIL_SENT','LI_CONNECT_SENT','FOLLOWUP_DUE','REPLIED')),
  -- outreach_stage is the headline shown in the UI. Email and LinkedIn run side
  -- by side, so scheduling reads these columns and outreach_logs instead.
  email_queued_at   TIMESTAMPTZ,
  li_dm_due_at      TIMESTAMPTZ,
  do_not_contact    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts(company_id);
CREATE INDEX IF NOT EXISTS idx_contacts_stage   ON contacts(outreach_stage);
CREATE INDEX IF NOT EXISTS idx_contacts_queued  ON contacts(email_queued_at) WHERE email_queued_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_li_due  ON contacts(li_dm_due_at) WHERE li_dm_due_at IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_contacts_email ON contacts(lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_contacts_profile ON contacts(company_id, profile_url) WHERE profile_url IS NOT NULL;

CREATE TABLE IF NOT EXISTS outreach_logs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id       UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel          TEXT NOT NULL CHECK (channel IN ('EMAIL','LINKEDIN_CONNECT','LINKEDIN_DM')),
  action_type      TEXT NOT NULL CHECK (action_type IN ('INITIAL','FOLLOWUP_DAY3','FOLLOWUP_DAY7')),
  smtp_message_id  TEXT,
  smtp_response    TEXT,
  delivery_status  TEXT NOT NULL CHECK (delivery_status IN
                     ('SENDING','SENT','DEFERRED','FAILED','BOUNCED','REPLIED')),
  executed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_outreach_logs_contact  ON outreach_logs(contact_id);
CREATE INDEX IF NOT EXISTS idx_outreach_logs_executed ON outreach_logs(executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_outreach_logs_msgid    ON outreach_logs(smtp_message_id);
-- One live attempt per step. A SENDING row is a claim, so a crash or a second
-- process can never send the same step twice.
CREATE UNIQUE INDEX IF NOT EXISTS uq_outreach_logs_step
  ON outreach_logs(contact_id, channel, action_type)
  WHERE delivery_status IN ('SENDING','SENT','BOUNCED','REPLIED');

CREATE TABLE IF NOT EXISTS daily_learning_plan (
  id                    SERIAL PRIMARY KEY,
  day_number            INTEGER NOT NULL CHECK (day_number BETWEEN 1 AND 30),
  track                 TEXT NOT NULL CHECK (track IN ('KumoMTA_Infra','FDE_AI_Systems','CRM_Data_Pipelines')),
  topic_title           TEXT NOT NULL,
  doc_url               TEXT NOT NULL,
  video_url             TEXT,
  practical_task        TEXT NOT NULL,
  english_pitch_prompt  TEXT NOT NULL,
  completed             BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at          TIMESTAMPTZ,
  user_notes            TEXT NOT NULL DEFAULT '',
  UNIQUE (day_number, track)
);

-- Single row of scheduler state. Sending starts paused on purpose.
CREATE TABLE IF NOT EXISTS outbound_state (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  paused         BOOLEAN NOT NULL DEFAULT TRUE,
  pause_reason   TEXT DEFAULT 'Sending has not been switched on yet.',
  breaker_open   BOOLEAN NOT NULL DEFAULT FALSE,
  breaker_since  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_send_at   TIMESTAMPTZ
);
INSERT INTO outbound_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Reply detection (src/outbound/jobs/inboxWatcher.ts).
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS inbox_state (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  mailbox       TEXT,                    -- account and folder last_uid belongs to
  uid_validity  TEXT,
  last_uid      BIGINT NOT NULL DEFAULT 0,
  checked_at    TIMESTAMPTZ,             -- last successful check
  last_error    TEXT
);
INSERT INTO inbox_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Only messages that belong to someone we emailed. Bodies are not stored.
CREATE TABLE IF NOT EXISTS inbound_messages (
  message_id   TEXT PRIMARY KEY,
  contact_id   UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('REPLY','OPT_OUT','AUTO','BOUNCE')),
  from_email   TEXT,
  subject      TEXT,
  received_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inbound_received ON inbound_messages(received_at DESC);
