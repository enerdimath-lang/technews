const axios = require('axios');
const { SEARCH_TERMS_TAGS, BACKEND_TERMS_TAGS, FDE_TERMS_TAGS, DATA_ENGINEERING_TERMS } = require('../config/searchTerms');
const profile = require('../config/profile');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Jobicy';
const API_URL = 'https://jobicy.com/api/v2/remote-jobs';

// Jobicy v2 documents `count`, `geo`, `industry` and `tag`. Only `tag` is a
// keyword search — verified live: tag=smtp → 0 results, tag=deliverability → 1,
// tag=email → 50, so the parameter really does filter rather than being ignored.
const COUNT = 50;

/**
 * Fetch jobs from Jobicy API, one request per tag.
 * @returns {Promise<Array>} Normalized job objects
 */
async function fetchJobs() {
  const allJobs = [];

  for (const tag of [...(profile.byId('email-infrastructure') ? SEARCH_TERMS_TAGS : []), ...(profile.byId('backend-automation') ? BACKEND_TERMS_TAGS : []), ...(profile.byId('fde-ai') ? FDE_TERMS_TAGS : []), ...(profile.byId('backend-automation') ? DATA_ENGINEERING_TERMS : [])]) {
    try {
      const response = await axios.get(API_URL, {
        params: { count: COUNT, tag },
        timeout: 10000
      });

      const jobs = response.data?.jobs || [];
      allJobs.push(...jobs.map(job => normalizeJob(job)));
    } catch (error) {
      // One bad tag shouldn't lose the whole run.
      problem(`[${SOURCE_NAME}] Error fetching tag "${tag}":`, error.message);
    }
  }

  // Deduplicate — tags overlap heavily (e.g. "smtp" ⊂ "email infrastructure").
  const seen = new Set();
  return allJobs.filter(j => {
    if (!j.apply_link || seen.has(j.apply_link)) return false;
    seen.add(j.apply_link);
    return true;
  });
}

/**
 * Normalize job data to standard format
 */
function normalizeJob(job) {
  return {
    job_title: job.jobTitle || job.title || '',
    company_name: job.companyName || job.company || '',
    location: job.jobGeo || 'Remote',
    job_type: job.jobType || 'Full-time',
    apply_link: job.url || '',
    email: '',
    salary: formatSalary(job.annualSalaryMin, job.annualSalaryMax, job.salaryCurrency),
    posted_date: job.pubDate || null,
    source: SOURCE_NAME,
    tags: job.jobIndustry ? [job.jobIndustry] : [],
    // The API already returns the JD; without it the matcher only ever sees the
    // title and can't detect SMTP/DKIM/deliverability skills.
    description: stripHtml(job.jobDescription || job.jobExcerpt || '')
  };
}

function stripHtml(s = '') {
  return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function formatSalary(min, max, currency = 'USD') {
  if (!min && !max) return 'Not specified';
  const curr = currency || 'USD';
  if (min && max) return `${curr} ${min.toLocaleString()} - ${max.toLocaleString()}`;
  if (min) return `${curr} ${min.toLocaleString()}+`;
  return `Up to ${curr} ${max.toLocaleString()}`;
}

module.exports = { fetchJobs };
