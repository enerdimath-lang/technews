/**
 * DB `score` column for jobs. Historically this was a separate compressed
 * ranking; now it just mirrors the profile-driven match score so the DB
 * column stays aligned with what the dashboard displays. The dashboard
 * itself re-scores in-memory via matchJob() and never trusts this column
 * as the final match, so drift between fetches doesn't matter.
 */

const { matchJob } = require('./matcher');

function scoreJob(job) {
  try {
    return matchJob(job).score;
  } catch {
    return 0;
  }
}

module.exports = { scoreJob };
