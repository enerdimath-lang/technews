/**
 * Reads the required years of experience out of a job title or description.
 * One parser for the filter, the matcher and the label, so they always agree.
 *
 * Returns { min, max } (max null for "3+ years"), or null when none is stated.
 * "Founded 20 years ago" and "18 years of age" are not requirements.
 */
// Not /i: scraped text often glues the next word on ("2+ YearsEmployment Type").
const YEARS = /(?<!\d)(\d{1,2})\s*(?:(?:-|–|—|to)\s*(\d{1,2})\s*)?(\+)?\s*(?:[Yy](?:ears?|rs?)(?![a-z])|Y(?:EARS?|RS?)\b)/g;
const NOT_A_REQUIREMENT = /^['’]?\s*(?:ago|old|of age|in business|of history|history|anniversary)/i;
const AFTER = /^['’]?\s*(?:in|with|working|building|of)\b/i;

function parseExperience(text = '', { trusted = false } = {}) {
  const s = String(text || '');
  for (const m of s.matchAll(YEARS)) {
    // Only the same sentence counts: "Trusted for 25 years. 2+ years of experience"
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 60).replace(/^\.\s*(?=exp)/i, ' ').split(/[.!?;\n]/)[0];
    const before = s.slice(Math.max(0, m.index - 40), m.index).split(/[.!?;\n]/).pop();
    if (NOT_A_REQUIREMENT.test(after)) continue;
    if (!trusted && !/experience|\bexp\b/i.test(before + after) && !(m[3] && AFTER.test(after))) continue;
    const min = Number(m[1]);
    return { min, max: m[3] ? null : Number(m[2] ?? min) };
  }
  return null;
}

/** From a job row: its own experience field, then the title, then the description. */
function jobExperience({ job_title, experience, description } = {}) {
  return parseExperience(experience, { trusted: true })
    || parseExperience(job_title, { trusted: true })
    || parseExperience(description);
}

module.exports = { parseExperience, jobExperience };
