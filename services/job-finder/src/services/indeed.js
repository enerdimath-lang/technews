const axios = require('axios');
const xml2js = require('xml2js');

const { SEARCH_TERMS_COMPACT } = require('../config/searchTerms');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Indeed';

// The RSS endpoint's `q` parameter is part of this fetcher's existing URL, so
// the search terms are all that change here. NOTE: as of this change Indeed's
// /rss endpoint returns 404 for every query, so this source yields 0 jobs
// regardless — the terms are corrected for when/if the feed returns.
async function fetchJobs() {
  try {
    const queries = SEARCH_TERMS_COMPACT.map(t => encodeURIComponent(t));
    const allJobs = [];

    for (const q of queries) {
      try {
        const url = `https://www.indeed.com/rss?q=${q}&l=India&fromage=7&sort=date`;
        const response = await axios.get(url, {
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'application/rss+xml, application/xml, text/xml'
          }
        });

        const parser = new xml2js.Parser({ explicitArray: false });
        const result = await parser.parseStringPromise(response.data);
        const items = result?.rss?.channel?.item || [];
        const jobs = Array.isArray(items) ? items : [items];
        allJobs.push(...jobs.map(normalizeJob));
      } catch (e) {
        problem(`[${SOURCE_NAME}] Query failed:`, e.message);
      }
    }

    // Deduplicate by link
    const seen = new Set();
    return allJobs.filter(j => {
      if (seen.has(j.apply_link)) return false;
      seen.add(j.apply_link);
      return true;
    });
  } catch (error) {
    problem(`[${SOURCE_NAME}] Error:`, error.message);
    return [];
  }
}

function normalizeJob(job) {
  return {
    job_title: job.title || '',
    company_name: job.source || job.author || '',
    location: job.location || 'India',
    job_type: 'Full-time',
    apply_link: job.link || job.guid || '',
    email: '',
    salary: 'Not specified',
    posted_date: job.pubDate || null,
    source: SOURCE_NAME,
    tags: []
  };
}

module.exports = { fetchJobs };
