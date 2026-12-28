const axios = require('axios');
const xml2js = require('xml2js');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'WeWorkRemotely';

// WWR has no keyword search — its search endpoint answers 406 to feed clients.
// It does expose per-category RSS, which is a real, supported filter. Alongside
// the original programming feed we now also read the two categories that carry
// mail-server / SMTP / backend-email roles. All three verified live (200 + items).
const FEEDS = [
  'https://weworkremotely.com/categories/remote-programming-jobs.rss',
  'https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss',
  'https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss'
];

/**
 * Fetch jobs from We Work Remotely RSS feeds
 * @returns {Promise<Array>} Normalized job objects
 */
async function fetchJobs() {
  const allJobs = [];

  for (const url of FEEDS) {
    try {
      const response = await axios.get(url, {
        timeout: 10000,
        headers: {
          'Accept': 'application/rss+xml, application/xml, text/xml'
        }
      });

      const parser = new xml2js.Parser({ explicitArray: false });
      const result = await parser.parseStringPromise(response.data);

      const items = result?.rss?.channel?.item || [];
      const jobs = Array.isArray(items) ? items : [items];

      allJobs.push(...jobs.map(job => normalizeJob(job)));
    } catch (error) {
      problem(`[${SOURCE_NAME}] Error fetching ${url}:`, error.message);
    }
  }

  // Deduplicate — a posting can sit in more than one category feed.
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
  // Parse title to extract company and position
  const titleParts = (job.title || '').split(':');
  const company = titleParts.length > 1 ? titleParts[0].trim() : '';
  const position = titleParts.length > 1 ? titleParts.slice(1).join(':').trim() : job.title;

  return {
    job_title: position || '',
    company_name: company || '',
    location: 'Remote',
    job_type: 'Full-time',
    apply_link: job.link || '',
    email: '',
    salary: 'Not specified',
    posted_date: job.pubDate || null,
    source: SOURCE_NAME,
    tags: job.category ? [job.category] : [],
    // The feed already carries the JD; the matcher needs it to see SMTP /
    // deliverability skills that never appear in a title.
    description: stripHtml(job.description || '')
  };
}

function stripHtml(s = '') {
  return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 8000);
}

module.exports = { fetchJobs };
