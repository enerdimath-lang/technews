/**
 * Application lifecycle vocabulary (Phase 6).
 *
 * One place that maps the user-facing pipeline
 *
 *   Saved → Selected → Applied → Recruiter Viewed → Recruiter Replied →
 *   Interview → Technical Round → HR Round → Offer / Rejected / Withdrawn
 *
 * onto the values the `applications.status` column actually accepts.
 *
 * SCHEMA NOTE
 * ───────────
 * `selected`, `recruiter-viewed` and `recruiter-replied` are NOT in the CHECK
 * constraint shipped in src/db/schema.sql, and there is no follow_up_date
 * column. Rather than change the schema, those three stages and follow-up dates
 * are gated behind an opt-in migration:
 *
 *   npm run db:migrate:applications      (src/db/migrations/002_application_tracking.sql)
 *
 * Until it is run, `availableStatuses()` returns only the 8 stages the current
 * schema can store, and follow-up dates are rejected with a clear message
 * instead of being silently dropped. Nothing is written that the DB can't hold.
 */

// order  → pipeline position, used for sorting and progress display
// db     → value stored in applications.status
// extended → true when it needs the opt-in migration
const STATUSES = [
  { id: 'saved',             label: 'Saved',            db: 'saved',               order: 10, extended: false },
  { id: 'selected',          label: 'Selected',         db: 'selected',            order: 20, extended: true  },
  { id: 'applied',           label: 'Applied',          db: 'applied',             order: 30, extended: false },
  { id: 'recruiter-viewed',  label: 'Recruiter Viewed', db: 'recruiter-viewed',    order: 40, extended: true  },
  { id: 'recruiter-replied', label: 'Recruiter Replied',db: 'recruiter-replied',   order: 50, extended: true  },
  { id: 'interview',         label: 'Interview',        db: 'interview',           order: 60, extended: false },
  { id: 'technical-round',   label: 'Technical Round',  db: 'technical-interview', order: 70, extended: false },
  { id: 'hr-round',          label: 'HR Round',         db: 'hr-screening',        order: 80, extended: false },
  { id: 'offer',             label: 'Offer',            db: 'offer',               order: 90, extended: false },
  { id: 'rejected',          label: 'Rejected',         db: 'rejected',            order: 95, extended: false },
  { id: 'withdrawn',         label: 'Withdrawn',        db: 'withdrawn',           order: 96, extended: false }
];

// Legacy/internal values that predate this phase. They still exist in the DB and
// in the auto-apply engine, so they must stay renderable — they are just not
// offered as choices in the tracking UI.
const LEGACY = [
  { id: 'new',        label: 'New',        db: 'new',        order: 0 },
  { id: 'pending',    label: 'Pending',    db: 'pending',    order: 5 },
  { id: 'applying',   label: 'Applying',   db: 'applying',   order: 25 },
  { id: 'auto-filled',label: 'Auto-filled',db: 'auto-filled',order: 26 },
  { id: 'submitted',  label: 'Submitted',  db: 'submitted',  order: 31 },
  { id: 'failed',     label: 'Failed',     db: 'failed',     order: 97 },
  { id: 'skipped',    label: 'Skipped',    db: 'skipped',    order: 98 },
  { id: 'ignored',    label: 'Ignored',    db: 'ignored',    order: 99 },
  { id: 'manager-interview', label: 'Manager Interview', db: 'manager-interview', order: 75 },
  { id: 'final-interview',   label: 'Final Interview',   db: 'final-interview',   order: 85 }
];

const BY_ID = new Map([...STATUSES, ...LEGACY].map(s => [s.id, s]));
const BY_DB = new Map([...STATUSES, ...LEGACY].map(s => [s.db, s]));

/**
 * Statuses that mean "this opportunity is closed" — the job should not come
 * back into the Daily Apply Queue.
 *
 * NOTE `saved` and `selected` are deliberately absent: shortlisting a job for
 * later must not make it vanish from tomorrow's queue.
 */
const CLOSED_DB_STATUSES = new Set([
  'applied', 'submitted', 'applying', 'auto-filled',
  'recruiter-viewed', 'recruiter-replied',
  'interview', 'technical-interview', 'hr-screening',
  'manager-interview', 'final-interview',
  'offer', 'rejected', 'withdrawn',
  'skipped', 'ignored'
]);

/** Statuses that count as "an application was actually sent". */
const APPLIED_DB_STATUSES = new Set([
  'applied', 'submitted',
  'recruiter-viewed', 'recruiter-replied',
  'interview', 'technical-interview', 'hr-screening',
  'manager-interview', 'final-interview',
  'offer', 'rejected'
]);

function toDb(id) { return BY_ID.get(id)?.db || null; }
function fromDb(dbValue) { return BY_DB.get(dbValue) || null; }
function label(dbValue) { return BY_DB.get(dbValue)?.label || dbValue || ''; }

/** The stages offerable right now, given whether the opt-in migration has run. */
function availableStatuses({ extendedEnabled }) {
  return STATUSES.filter(s => extendedEnabled || !s.extended);
}

function isClosed(dbValue) { return CLOSED_DB_STATUSES.has(dbValue); }
function isApplied(dbValue) { return APPLIED_DB_STATUSES.has(dbValue); }

module.exports = {
  STATUSES, LEGACY,
  CLOSED_DB_STATUSES, APPLIED_DB_STATUSES,
  toDb, fromDb, label, availableStatuses, isClosed, isApplied
};
