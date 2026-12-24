const axios = require('axios');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Arbeitnow';
const API_URL = 'https://www.arbeitnow.com/api/job-board-api';

// No query change on purpose. `?search=` is echoed back in `meta` but does not
// filter — search=deliverability still returns all 175 rows, none of which
// contain the term. Only `page` is a real parameter here.

/**
 * Fetch jobs from Arbeitnow API
 * @returns {Promise<Array>} Normalized job objects
 */
async function fetchJobs() {
  try {
    const response = await axios.get(API_URL, {
      timeout: 10000
    });

    const jobs = response.data?.data || [];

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
    location: job.location || (job.remote ? 'Remote' : 'On-site'),
    job_type: job.job_types ? job.job_types.join(', ') : 'Full-time',
    apply_link: job.url || '',
    email: '',
    salary: 'Not specified',
    posted_date: job.created_at || null,
    source: SOURCE_NAME,
    tags: job.tags || [],
    description: stripHtml(job.description || '')
  };
}

function stripHtml(s = '') {
  return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 8000);
}

module.exports = { fetchJobs };
