-- ─────────────────────────────────────────────────────────────────────────────
-- Phase 6 — OPT-IN application-tracking migration.
--
-- This file is NOT run at startup. src/db/schema.sql is untouched.
-- Apply it deliberately, when you want the full 11-stage pipeline:
--
--     npm run db:migrate:applications
--
-- It adds, additively:
--   1. applications.follow_up_date   — the follow-up date field (Phase 6 §7)
--   2. three pipeline stages the shipped CHECK constraint doesn't allow:
--        selected, recruiter-viewed, recruiter-replied
--
-- It does not drop, rename or rewrite any column, and never touches the `jobs`
-- table, the matching pipeline or the Daily Apply Queue. Existing rows keep
-- their status untouched. Re-running it is safe.
--
-- Until this runs, the app works with the 8 stages the current schema allows and
-- refuses follow-up dates with an explicit error rather than losing the data.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE applications ADD COLUMN IF NOT EXISTS follow_up_date DATE;

CREATE INDEX IF NOT EXISTS idx_applications_follow_up
  ON applications(follow_up_date)
  WHERE follow_up_date IS NOT NULL;

-- Widen the status CHECK constraint. Postgres has no "ADD CHECK IF NOT EXISTS",
-- and schema.sql already drops+recreates this same constraint on every startup,
-- so doing it here follows the pattern this project already uses.
--
-- IMPORTANT: schema.sql recreates the NARROWER list on the next startup. The
-- npm script re-applies this file after any schema run, and the app's runtime
-- capability probe reports the current state either way.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'applications_status_check') THEN
    ALTER TABLE applications DROP CONSTRAINT applications_status_check;
  END IF;
  ALTER TABLE applications ADD CONSTRAINT applications_status_check CHECK (status IN (
    -- everything schema.sql allows today …
    'new','pending','applying','applied','failed','skipped','ignored','interview',
    'saved','auto-filled','submitted','hr-screening','technical-interview',
    'manager-interview','final-interview','offer','rejected','withdrawn',
    -- … plus the three Phase 6 stages
    'selected','recruiter-viewed','recruiter-replied'
  ));
END $$;
