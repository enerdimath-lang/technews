#!/usr/bin/env node
require('dotenv').config();

const db = require('../db');
const { matchJob } = require('../utils/matcher');
const { analyzeJob } = require('../services/intelligence');
const { getCompanyCategory } = require('../config/companies');

async function refreshMatches() {
  const startedAt = Date.now();
  await db.init();

  const batchSize = 100;
  let offset = 0;
  let total = 0;
  let updated = 0;

  console.log('[refresh:matches] starting database match refresh (existing jobs only)');

  while (true) {
    const res = await db.query(
      `SELECT id, job_title, description, company_name, company_category, location, remote,
              tags, score, matched_skills, missing_skills,
              deliverability_score, infrastructure_score, apply_link
       FROM jobs
       ORDER BY id
       LIMIT $1 OFFSET $2`,
      [batchSize, offset]
    );

    const jobs = res.rows;
    if (!jobs.length) break;

    for (const row of jobs) {
      total += 1;

      const job = {
        ...row,
        tags: Array.isArray(row.tags) ? row.tags : (typeof row.tags === 'string' ? JSON.parse(row.tags) : []),
        company_category: row.company_category || getCompanyCategory(row.company_name) || '',
        remote: row.remote === true || row.remote === 'true'
      };

      const matchResult = matchJob(job);
      const companyMeta = { category: job.company_category || '' };
      const intelligence = analyzeJob(job, matchResult, companyMeta);

      const nextScore = Number(matchResult.score ?? 0);
      const nextMatchedSkills = Array.isArray(matchResult.matchedKeywords) ? matchResult.matchedKeywords : [];
      const nextMissingSkills = Array.isArray(matchResult.missingKeywords) ? matchResult.missingKeywords : [];
      const nextDeliverabilityScore = Number(matchResult.deliverabilityScore ?? 0);
      const nextInfrastructureScore = Number(matchResult.infrastructureScore ?? 0);

      const changed =
        Number(row.score ?? 0) !== nextScore ||
        JSON.stringify(row.matched_skills || []) !== JSON.stringify(nextMatchedSkills) ||
        JSON.stringify(row.missing_skills || []) !== JSON.stringify(nextMissingSkills) ||
        Number(row.deliverability_score ?? 0) !== nextDeliverabilityScore ||
        Number(row.infrastructure_score ?? 0) !== nextInfrastructureScore;

      if (changed) {
        await db.query(
          `UPDATE jobs
           SET score = $1,
               matched_skills = $2::jsonb,
               missing_skills = $3::jsonb,
               deliverability_score = $4,
               infrastructure_score = $5
           WHERE id = $6`,
          [
            nextScore,
            JSON.stringify(nextMatchedSkills),
            JSON.stringify(nextMissingSkills),
            nextDeliverabilityScore,
            nextInfrastructureScore,
            row.id
          ]
        );
        updated += 1;
      }

      if (total % 100 === 0) {
        console.log(`[refresh:matches] processed ${total} jobs; updated ${updated}`);
      }

      // Recommendation/readiness are recalculated for the current profile but
      // are not persisted because the existing schema does not contain columns
      // for them.
      void intelligence.recommendation;
      void intelligence.readiness;
    }

    offset += jobs.length;
    if (jobs.length < batchSize) break;
  }

  const elapsedMs = Date.now() - startedAt;
  console.log(`[refresh:matches] complete: total_jobs=${total}, jobs_updated=${updated}, execution_time_ms=${elapsedMs}`);
}

refreshMatches().then(() => db.close()).catch((err) => {
  console.error('[refresh:matches] failed', err);
  process.exit(1);
});
