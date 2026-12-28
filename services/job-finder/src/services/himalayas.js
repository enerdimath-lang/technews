const axios = require('axios');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Himalayas';
const API_URL = 'https://himalayas.app/jobs/api';
// No query change on purpose. This API takes `limit` and `offset` only —
// `search`, `q`, `keyword` and `query` were all probed and are silently ignored.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

/**
 * Fetch jobs from Himalayas API
 * @returns {Promise<Array>} Normalized job objects
 */
// `limit` and `offset` are this API's only real parameters, and offset really
// does page (verified: 5 pages → 98 unique postings vs the 20 a single call
// returns). No keyword search exists here, so pagination is the only lever.
const PAGE_SIZE = 20;
const PAGES = 5;

async function fetchJobs() {
  const allJobs = [];

  for (let page = 0; page < PAGES; page++) {
    try {
      const response = await axios.get(API_URL, {
        params: { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
        timeout: 10000,
        headers: {
          'User-Agent': UA,
          'Accept': 'application/json, text/plain, */*',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });

      const jobs = response.data?.jobs || [];
      if (jobs.length === 0) break;
      allJobs.push(...jobs.map(job => normalizeJob(job)));
    } catch (error) {
      if (error.response?.status === 403) {
        // Known: Himalayas blocks unknown clients. Silent WARN — not actionable without scraping.
        problem(`[${SOURCE_NAME}] 403 (blocked) — skipping this run`);
      } else {
        problem(`[${SOURCE_NAME}] Error fetching jobs:`, error.message);
      }
      break;
    }
  }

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
    job_title: job.title || '',
    company_name: job.companyName || job.company || '',
    location: job.location || 'Remote',
    job_type: job.type || 'Full-time',
    apply_link: job.applicationLink || job.url || '',
    email: job.applicationEmail || '',
    salary: formatSalary(job.minSalary, job.maxSalary),
    posted_date: job.pubDate || job.postedAt || null,
    source: SOURCE_NAME,
    tags: job.categories || job.skills || [],
    description: stripHtml(job.description || job.excerpt || '')
  };
}

function stripHtml(s = '') {
  return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 8000);
}

function formatSalary(min, max) {
  if (!min && !max) return 'Not specified';
  if (min && max) return `$${min.toLocaleString()} - $${max.toLocaleString()}`;
  if (min) return `$${min.toLocaleString()}+`;
  return `Up to $${max.toLocaleString()}`;
}

module.exports = { fetchJobs };
