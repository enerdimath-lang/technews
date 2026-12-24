const axios = require('axios');
const { problem } = require('./sourceHealth');

// Free to use with a link back to Remote OK, which apply_link and the source
// name on each job provide: https://remoteok.com/api
const SOURCE_NAME = 'RemoteOK';
const API_URL = 'https://remoteok.com/api';

async function fetchJobs() {
  try {
    const { data } = await axios.get(API_URL, { headers: { 'User-Agent': 'Job Aggregator Bot' }, timeout: 15000 });
    // The first item is the API terms, not a job.
    return (Array.isArray(data) ? data : []).filter(j => j.position && j.url).map(normalizeJob);
  } catch (error) {
    problem(`[${SOURCE_NAME}] Error fetching jobs:`, error.message);
    return [];
  }
}

function normalizeJob(job) {
  return {
    job_title: job.position,
    company_name: job.company || '',
    location: job.location || 'Remote',
    remote: true,
    job_type: 'Full-time',
    apply_link: job.url,
    email: '',
    salary: formatSalary(job.salary_min, job.salary_max),
    posted_date: job.date || null,
    source: SOURCE_NAME,
    tags: job.tags || [],
    description: String(job.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  };
}

function formatSalary(min, max) {
  if (min && max) return `$${min.toLocaleString('en-US')} - $${max.toLocaleString('en-US')}`;
  if (min) return `$${min.toLocaleString('en-US')}+`;
  return max ? `Up to $${max.toLocaleString('en-US')}` : 'Not specified';
}

module.exports = { fetchJobs };
