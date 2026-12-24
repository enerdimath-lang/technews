const {
  jobRoleKeywords,
  seniorLevelKeywords,
  excludeKeywords,
  excludeTitleKeywords,
  experienceConfig
} = require('../config/keywords');
const { isTargetRole } = require('../config/roleFamilies');
const { parseExperience } = require('./experience');

// Whole words only (plural allowed), so "intern" does not match "Internal" or
// "International", and "lead" does not match "Leadership".
const wordList = words => new RegExp(`(?<![a-z])(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})s?(?![a-z])`, 'i');
const SENIOR = wordList(seniorLevelKeywords);
const JUNIOR = wordList(excludeKeywords);
const WRONG_DOMAIN = wordList(excludeTitleKeywords);
const INTERNSHIP = wordList(['intern', 'internship']);

/**
 * Is this job in scope for a role family of any active profile?
 *
 * Role scope is defined in src/config/roleFamilies.js. Passing a custom keyword
 * list falls back to the legacy substring behaviour (still used by the Excel
 * export and any caller narrowing to a different domain).
 */
function matchesRoleKeywords(title, customKeywords = null, blob = '', profile = undefined) {
  if (customKeywords) {
    const lowerTitle = title.toLowerCase();
    return customKeywords.some(keyword => lowerTitle.includes(keyword.toLowerCase()));
  }
  return isTargetRole(title, blob || title, { profile });
}

/**
 * Accept jobs in the target experience band (default 1..3 yrs).
 * Reject: senior 5+, principal, staff engineer, director, VP (via
 * seniorLevelKeywords), internships (via excludeKeywords), and explicit
 * year-ranges that fall outside the band.
 */
function isRightExperienceLevel(title, experienceText = '') {
  title = title.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // "Sênior" is senior
  if (SENIOR.test(title) || JUNIOR.test(title)) return false;

  // Roman-numeral seniority in the title. II is a 2-4 year level, so it stays.
  if (/\b(?:III|IV|V)\b/.test(title)) return false;
  if (/level\s*[3-9]/i.test(title)) return false; // title only: descriptions mention "level 3 support"

  const MIN = experienceConfig.minYears;
  const MAX = experienceConfig.maxYears;

  const need = parseExperience(title, { trusted: true }) || parseExperience(experienceText);
  if (!need) return true;
  return need.min <= MAX && (need.max === null || need.max >= MIN);
}

/**
 * Filter jobs — must match role AND right experience level AND not be on the
 * excluded-title list (graphic designer, SEO, HR, Android/Flutter, etc.).
 * `profile` limits the role check to one profile's titles.
 */
function filterJobs(jobs, customKeywords = null, { profile } = {}) {
  return jobs.filter(job => {
    const title = job.job_title || job.title || '';
    // Description contains the years-of-experience text on most job boards, and
    // the context detectors for the "Backend Engineer (…)" families read it.
    const description = job.description || '';
    const experience = job.experience || job.requirements || description || '';
    const tagsStr = Array.isArray(job.tags) ? job.tags.join(' ') : (job.tags || '');
    const blob = `${title} ${description} ${tagsStr}`;
    const jobType = String(job.job_type || '').toLowerCase();
    const link = (job.apply_link || '').toLowerCase();
    const tags = tagsStr.toLowerCase();

    // Exclude internships by job_type, link, or tags
    if (INTERNSHIP.test(jobType)) return false;
    if (link.includes('/internship')) return false;
    if (INTERNSHIP.test(tags)) return false;

    // Exclude wrong-domain titles (graphic designer, SEO, HR, Android, etc.)
    if (WRONG_DOMAIN.test(title)) return false;

    // Must fall into a target role family (title, with description context for
    // the ambiguous ones).
    if (!matchesRoleKeywords(title, customKeywords, blob, profile)) return false;

    // Must be right experience level
    if (!isRightExperienceLevel(title, experience)) return false;

    return true;
  });
}

/**
 * Best-effort display label for the experience column.
 * Says so when the posting states no requirement, instead of guessing one.
 */
function extractExperience(title = '', experienceText = '') {
  const need = parseExperience(title, { trusted: true }) || parseExperience(experienceText);
  if (need) return need.max === null ? `${need.min}+ yrs` : need.max === need.min ? `${need.min} yrs` : `${need.min}-${need.max} yrs`;

  const t = title.toLowerCase();
  if (/\bjunior\b|\bjr\.?\b|\bentry[\s-]?level\b|\bassociate\b|\bgraduate\b/.test(t)) return '0-1 yr';
  if (/\bI\b/.test(title)) return '1 yr';

  return 'Not stated';
}

module.exports = {
  matchesRoleKeywords,
  isRightExperienceLevel,
  extractExperience,
  filterJobs
};
