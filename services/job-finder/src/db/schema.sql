-- Postgres schema for Job Aggregator
-- Runs on every startup; all statements are idempotent.

CREATE TABLE IF NOT EXISTS jobs (
  id               SERIAL PRIMARY KEY,
  external_id      TEXT,
  job_title        TEXT NOT NULL,
  normalized_title TEXT DEFAULT '',
  company_name     TEXT DEFAULT '',
  company_tier     INTEGER DEFAULT 3,
  location         TEXT DEFAULT '',
  country          TEXT DEFAULT '',
  remote           BOOLEAN DEFAULT FALSE,
  job_type         TEXT DEFAULT 'Full-time',
  apply_link       TEXT UNIQUE NOT NULL,
  email            TEXT DEFAULT '',
  salary           TEXT DEFAULT 'Not specified',
  posted_date      TIMESTAMPTZ,
  source           TEXT NOT NULL,
  tags             JSONB DEFAULT '[]'::jsonb,
  score            INTEGER DEFAULT 0,
  description      TEXT DEFAULT '',
  matched_skills        JSONB DEFAULT '[]'::jsonb,
  missing_skills        JSONB DEFAULT '[]'::jsonb,
  company_category      TEXT DEFAULT '',
  deliverability_score  INTEGER DEFAULT 0,
  infrastructure_score  INTEGER DEFAULT 0,
  fetched_at       TIMESTAMPTZ DEFAULT NOW(),
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Idempotent migrations for existing installs
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS description         TEXT DEFAULT '';
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS matched_skills      JSONB DEFAULT '[]'::jsonb;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS missing_skills      JSONB DEFAULT '[]'::jsonb;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS company_category    TEXT DEFAULT '';
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS deliverability_score INTEGER DEFAULT 0;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS infrastructure_score INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_jobs_source_external
  ON jobs(source, external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_jobs_source      ON jobs(source);
CREATE INDEX IF NOT EXISTS idx_jobs_posted      ON jobs(posted_date DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_fetched     ON jobs(fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_score       ON jobs(score DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_created_at  ON jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_remote      ON jobs(remote);
CREATE INDEX IF NOT EXISTS idx_jobs_country     ON jobs(country);

CREATE TABLE IF NOT EXISTS applications (
  id             SERIAL PRIMARY KEY,
  job_id         INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  status         TEXT NOT NULL DEFAULT 'new'
                 CHECK (status IN (
                   'new','pending','applying','applied','failed','skipped','ignored','interview',
                   'saved','auto-filled','submitted','hr-screening','technical-interview',
                   'manager-interview','final-interview','offer','rejected','withdrawn',
                   'selected','recruiter-viewed','recruiter-replied'
                 )),
  strategy       TEXT DEFAULT '',
  error_message  TEXT DEFAULT '',
  notes          TEXT DEFAULT '',
  resume_version TEXT DEFAULT '',
  applied_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);

-- Idempotent migrations for existing installs
ALTER TABLE applications ADD COLUMN IF NOT EXISTS notes          TEXT DEFAULT '';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS resume_version TEXT DEFAULT '';
-- Widen the status CHECK constraint on existing installs (Postgres has no
-- ALTER … ADD CHECK IF NOT EXISTS, so we drop+recreate defensively). The list
-- must include every status any migration allows: this runs on each start, and a
-- narrower list than the stored rows would stop the app from starting.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'applications_status_check'
  ) THEN
    ALTER TABLE applications DROP CONSTRAINT applications_status_check;
  END IF;
  ALTER TABLE applications ADD CONSTRAINT applications_status_check CHECK (status IN (
    'new','pending','applying','applied','failed','skipped','ignored','interview',
    'saved','auto-filled','submitted','hr-screening','technical-interview',
    'manager-interview','final-interview','offer','rejected','withdrawn',
    'selected','recruiter-viewed','recruiter-replied'
  ));
END $$;

CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status);

CREATE TABLE IF NOT EXISTS user_profile (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  full_name      TEXT DEFAULT '',
  email          TEXT DEFAULT '',
  phone          TEXT DEFAULT '',
  location       TEXT DEFAULT '',
  summary        TEXT DEFAULT '',
  skills         JSONB DEFAULT '[]'::jsonb,
  experience     JSONB DEFAULT '[]'::jsonb,
  education      JSONB DEFAULT '[]'::jsonb,
  resume_path    TEXT DEFAULT '',
  linkedin_url   TEXT DEFAULT '',
  github_url     TEXT DEFAULT '',
  portfolio_url  TEXT DEFAULT '',
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO user_profile (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Normalize legacy per-company source values (e.g. "CompanyPortal:Stripe") to "CompanyPortals"
UPDATE jobs SET source = 'CompanyPortals' WHERE source LIKE 'CompanyPortal%' AND source <> 'CompanyPortals';

CREATE TABLE IF NOT EXISTS application_logs (
  id               SERIAL PRIMARY KEY,
  application_id   INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  step             TEXT NOT NULL,
  message          TEXT DEFAULT '',
  screenshot_path  TEXT DEFAULT '',
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_application_logs_app ON application_logs(application_id);

-- User-imported referral targets (CSV-loaded). Polled in addition to the
-- static src/config/companies.js list when CompanyPortals fetches.
CREATE TABLE IF NOT EXISTS tracked_companies (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  career_url  TEXT NOT NULL UNIQUE,
  ats         TEXT DEFAULT 'custom',
  stack       TEXT,
  dsa_level   TEXT,
  hq          TEXT,
  active      BOOLEAN DEFAULT TRUE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracked_companies_active ON tracked_companies(active);

-- Manually-curated referral leads. Each row = one role the user found by
-- visiting the company's careers page (these are the ats='custom' targets
-- that can't be polled via an ATS API).
CREATE TABLE IF NOT EXISTS manual_jobs (
  id          SERIAL PRIMARY KEY,
  company_id  INTEGER NOT NULL REFERENCES tracked_companies(id) ON DELETE CASCADE,
  job_title   TEXT,
  job_id      TEXT,
  job_url     TEXT,
  notes       TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_manual_jobs_company ON manual_jobs(company_id);

-- Phase 11: tailored resume versions.
-- Each row is a job-specific variant of the master resume (which stays in
-- user_profile.resume_path). `content` is a structured JSON snapshot so we
-- can re-render as text / HTML / DOCX later without re-tailoring.
CREATE TABLE IF NOT EXISTS resume_versions (
  id             SERIAL PRIMARY KEY,
  label          TEXT NOT NULL DEFAULT 'v1',           -- Master / v1 / v2 / v3 / etc.
  job_id         INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  target_company TEXT DEFAULT '',
  target_role    TEXT DEFAULT '',
  notes          TEXT DEFAULT '',
  content        JSONB NOT NULL DEFAULT '{}'::jsonb,
  ats_score      INTEGER DEFAULT 0,
  keyword_coverage NUMERIC(5,2) DEFAULT 0,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resume_versions_job     ON resume_versions(job_id);
CREATE INDEX IF NOT EXISTS idx_resume_versions_created ON resume_versions(created_at DESC);

-- Follow-up dates (once an opt-in migration, now standard: the daily summary needs them).
ALTER TABLE applications ADD COLUMN IF NOT EXISTS follow_up_date DATE;
CREATE INDEX IF NOT EXISTS idx_applications_follow_up ON applications(follow_up_date) WHERE follow_up_date IS NOT NULL;

-- When each application reached each status. A trigger records it, so every
-- code path is covered. History starts when this table is first created.
CREATE TABLE IF NOT EXISTS application_events (
  id              SERIAL PRIMARY KEY,
  application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  status          TEXT NOT NULL,
  at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_application_events_app ON application_events(application_id, at);

CREATE OR REPLACE FUNCTION log_application_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO application_events (application_id, status) VALUES (NEW.id, NEW.status);
  END IF;
  RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER trg_application_status AFTER INSERT OR UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION log_application_status();

-- One row per source per fetch, for the source health table. Kept 90 days.
CREATE TABLE IF NOT EXISTS source_runs (
  id      SERIAL PRIMARY KEY,
  run_at  TIMESTAMPTZ NOT NULL,
  source  TEXT NOT NULL,
  jobs    INTEGER NOT NULL,
  ms      INTEGER NOT NULL,
  error   TEXT
);
CREATE INDEX IF NOT EXISTS idx_source_runs ON source_runs(source, run_at DESC);

-- Small one-off values, such as the last day the summary email went out.
CREATE TABLE IF NOT EXISTS app_state (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
