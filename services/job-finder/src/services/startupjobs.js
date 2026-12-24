const axios = require('axios');
const xml2js = require('xml2js');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Startup.jobs';
const API_URL = 'https://startup.jobs/feed';

/**
 * Fetch jobs from Startup.jobs RSS feed
 * @returns {Promise<Array>} Normalized job objects
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

async function fetchJobs() {
  try {
    const response = await axios.get(API_URL, {
      timeout: 10000,
      headers: {
        'Accept': 'application/rss+xml, application/xml, text/xml',
        'User-Agent': UA,
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });

    const parser = new xml2js.Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(response.data);

    const items = result?.rss?.channel?.item || [];
    const jobs = Array.isArray(items) ? items : [items];

    return jobs.map(job => normalizeJob(job));
  } catch (error) {
    if (error.response?.status === 403) {
      problem(`[${SOURCE_NAME}] 403 (blocked) — skipping this run`);
    } else {
      problem(`[${SOURCE_NAME}] Error fetching jobs:`, error.message);
    }
    return [];
  }
}

/**
 * Normalize job data to standard format
 */
function normalizeJob(job) {
  return {
    job_title: job.title || '',
    company_name: job.author || '',
    location: extractLocation(job.description) || 'Remote',
    job_type: 'Full-time',
    apply_link: job.link || '',
    email: '',
    salary: 'Not specified',
    posted_date: job.pubDate || null,
    source: SOURCE_NAME,
    tags: job.category ? (Array.isArray(job.category) ? job.category : [job.category]) : []
  };
}

function extractLocation(description) {
  if (!description) return 'Remote';
  const match = description.match(/location[:\s]+([^<,]+)/i);
  return match ? match[1].trim() : 'Remote';
}

module.exports = { fetchJobs };
