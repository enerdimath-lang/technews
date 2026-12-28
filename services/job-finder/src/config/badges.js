/**
 * Match-score badges.
 *
 * The dashboard shows a single, unambiguous verdict per job so the user can
 * triage without reading the score breakdown:
 *
 *   90–100  Apply Now
 *   80–89   High Priority
 *   70–79   Good Match
 *   < 70    Below Threshold  (hidden unless minScore is lowered explicitly)
 *
 * `defaultMinScore` is the floor the API and dashboard apply when the caller
 * doesn't say otherwise. It intentionally equals the lowest badged tier: if a
 * job doesn't earn a badge, it doesn't earn a row in the table.
 */

const BADGES = [
  { id: 'apply-now',     label: 'Apply Now',     min: 90, max: 100, className: 'badge-apply-now' },
  { id: 'high-priority', label: 'High Priority', min: 80, max: 89,  className: 'badge-high-priority' },
  { id: 'good-match',    label: 'Good Match',    min: 70, max: 79,  className: 'badge-good-match' }
];

// Fallback for jobs surfaced only because the user lowered the threshold.
const BELOW_THRESHOLD = {
  id: 'below-threshold',
  label: 'Below Threshold',
  min: 0,
  max: 69,
  className: 'badge-below-threshold'
};

const DEFAULT_MIN_SCORE = 70;

/** Score → badge descriptor. Never returns null. */
function getBadge(score) {
  const s = Number(score) || 0;
  return BADGES.find(b => s >= b.min) || BELOW_THRESHOLD;
}

/** Does this score clear the badged floor (i.e. is it worth showing)? */
function isBadged(score) {
  return (Number(score) || 0) >= DEFAULT_MIN_SCORE;
}

module.exports = { BADGES, BELOW_THRESHOLD, DEFAULT_MIN_SCORE, getBadge, isBadged };
