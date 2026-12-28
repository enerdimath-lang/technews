const axios = require('axios');
const xml2js = require('xml2js');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'HasJob';
const API_URL = 'https://hasjob.co/feed';

/**
 * Fetch jobs from HasJob RSS feed (India focused)
 * @returns {Promise<Array>} Normalized job objects
 */
async function fetchJobs() {
  try {
    const response = await axios.get(API_URL, {
      timeout: 10000,
      headers: {
        'Accept': 'application/rss+xml, application/xml, text/xml'
      }
    });

    const parser = new xml2js.Parser({ explicitArray: false });
    const result = await parser.parseStringPromise(response.data);

    const items = result?.rss?.channel?.item || result?.feed?.entry || [];
    const jobs = Array.isArray(items) ? items : [items];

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
  // Handle title being an object or string
  const titleStr = typeof job.title === 'string' ? job.title :
    (job.title?._ || job.title?.$t || String(job.title || ''));

  return {
    job_title: titleStr,
    company_name: extractCompany(titleStr) || '',
    location: job.location || 'India',
    job_type: 'Full-time',
    apply_link: typeof job.link === 'string' ? job.link :
      (job.link?.href || job.link?._ || job.guid || ''),
    email: '',
    salary: 'Not specified',
    posted_date: job.pubDate || job.published || null,
    source: SOURCE_NAME,
    tags: []
  };
}

function extractCompany(title) {
  // HasJob titles often have format "Position at Company"
  if (typeof title !== 'string') return '';
  const match = title.match(/at\s+(.+?)(?:\s*\(|$)/i);
  return match ? match[1].trim() : '';
}

module.exports = { fetchJobs };
