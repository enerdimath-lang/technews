const axios = require('axios');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Remotive';
const API_URL = 'https://remotive.com/api/remote-jobs';

// No query change here on purpose. Remotive documents a `search` parameter, but
// it is verified dead against the live API: search=python, search=nurse and
// search=deliverability all return the identical 20 rows. Adding it would be a
// no-op, so the fetch stays exactly as it was.

/**
 * Fetch jobs from Remotive API
 * @returns {Promise<Array>} Normalized job objects
 */
async function fetchJobs() {
  try {
    const response = await axios.get(API_URL, {
      timeout: 10000
    });

    const jobs = response.data?.jobs || [];

    return jobs.map(job => normalizeJob(job));
  } catch (error) {
    problem(`[${SOURCE_NAME}] Error fetching jobs:`, error.message);
    return [];
  }
}

/**
 * Normalize job data to standard format
 */
function normalizeJob(job) {
  return {
    job_title: job.title || '',
    company_name: job.company_name || '',
    location: job.candidate_required_location || 'Remote',
    job_type: job.job_type || 'Full-time',
    apply_link: job.url || '',
    email: '',
    salary: job.salary || 'Not specified',
    posted_date: job.publication_date || null,
    source: SOURCE_NAME,
    tags: job.tags || [],
    description: stripHtml(job.description || '')
  };
}

function stripHtml(s = '') {
  return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 8000);
}

module.exports = { fetchJobs };
