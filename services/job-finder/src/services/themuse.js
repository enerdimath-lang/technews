const axios = require('axios');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'The Muse';
const API_URL = 'https://www.themuse.com/api/public/jobs';

// No query change on purpose. The Muse supports `page`, `category`, `level`,
// `location` and `company` — none of which is a keyword search, and its
// `category` list is a fixed enum with no email/deliverability entry. An
// undocumented `?q=` was probed and is ignored (identical results).

/**
 * Fetch jobs from The Muse API
 * @returns {Promise<Array>} Normalized job objects
 */
async function fetchJobs() {
  try {
    // Fetch multiple pages for more results
    const allJobs = [];

    for (let page = 1; page <= 3; page++) {
      const response = await axios.get(API_URL, {
        params: { page },
        timeout: 10000
      });

      const jobs = response.data?.results || [];
      allJobs.push(...jobs);

      if (jobs.length === 0) break;
    }

    return allJobs.map(job => normalizeJob(job));
  } catch (error) {
    problem(`[${SOURCE_NAME}] Error fetching jobs:`, error.message);
    return [];
  }
}

/**
 * Normalize job data to standard format
 */
function normalizeJob(job) {
  const locations = job.locations?.map(l => l.name).join(', ') || 'Remote';
  const levels = job.levels?.map(l => l.name).join(', ') || '';

  return {
    job_title: job.name || '',
    company_name: job.company?.name || '',
    location: locations,
    job_type: job.type || 'Full-time',
    apply_link: job.refs?.landing_page || '',
    email: '',
    salary: 'Not specified',
    posted_date: job.publication_date || null,
    source: SOURCE_NAME,
    tags: job.categories?.map(c => c.name) || [],
    experience: levels,
    description: stripHtml(job.contents || '')
  };
}

function stripHtml(s = '') {
  return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 8000);
}

module.exports = { fetchJobs };
