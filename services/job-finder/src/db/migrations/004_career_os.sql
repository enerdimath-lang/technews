-- Career OS: three-track learning hub, international discovery, manual outreach.
-- Applied on every startup after 003. Additive and idempotent: it adds columns
-- and widens CHECK lists. It never deletes or rewrites a stored row.

-- ── Learning ──
ALTER TABLE daily_learning_plan ADD COLUMN IF NOT EXISTS summary_notes JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE daily_learning_plan ADD COLUMN IF NOT EXISTS quiz JSONB;
ALTER TABLE daily_learning_plan ADD COLUMN IF NOT EXISTS seconds_spent INTEGER NOT NULL DEFAULT 0;
-- CRM_Data_Pipelines stays allowed: its rows are kept, and shown only if they hold progress.
ALTER TABLE daily_learning_plan DROP CONSTRAINT IF EXISTS daily_learning_plan_track_check;
ALTER TABLE daily_learning_plan ADD CONSTRAINT daily_learning_plan_track_check
  CHECK (track IN ('FDE_AI_Systems','SEO_Marketing','KumoMTA_Infra','CRM_Data_Pipelines'));

-- ── Companies ──
ALTER TABLE companies ADD COLUMN IF NOT EXISTS country TEXT;            -- display name, NULL = unknown
ALTER TABLE companies ADD COLUMN IF NOT EXISTS linkedin_url TEXT;       -- the company page
ALTER TABLE companies ADD COLUMN IF NOT EXISTS seo_audit JSONB;         -- homepage checks; NULL = page not read
ALTER TABLE companies ADD COLUMN IF NOT EXISTS contacts_checked_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_companies_country ON companies(country);
ALTER TABLE companies DROP CONSTRAINT IF EXISTS companies_source_check;
ALTER TABLE companies ADD CONSTRAINT companies_source_check CHECK (source IN
  ('GitHub_API','HackerNews_API','ProductHunt_RSS','YC_Directory','Apollo_CSV','Wellfound_CSV','YC_CSV','Manual'));

-- ── Contacts ──
ALTER TABLE contacts DROP CONSTRAINT IF EXISTS contacts_email_source_check;
ALTER TABLE contacts ADD CONSTRAINT contacts_email_source_check
  CHECK (email_source IN ('imported','manual','guessed','website','hunter','apollo'));

-- ── Outreach sent by hand (Gmail compose link) ──
-- The scheduler never follows up on these: the reply would land in another mailbox.
ALTER TABLE outreach_logs ADD COLUMN IF NOT EXISTS manual BOOLEAN NOT NULL DEFAULT FALSE;

-- Adds "I can start immediately, or a one-week paid trial" to drafted pitches.
ALTER TABLE outbound_state ADD COLUMN IF NOT EXISTS offer_trial BOOLEAN NOT NULL DEFAULT TRUE;
