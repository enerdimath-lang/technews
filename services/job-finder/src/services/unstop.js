const axios = require('axios');
const { SEARCH_TERMS_COMPACT } = require('../config/searchTerms');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Unstop';
const API_URL = 'https://unstop.com/api/public/opportunity/search/jobs';

// Only the `keyword` value changes — same endpoint, same POST body shape.
// NOTE: Unstop currently answers 403 to this client for every keyword, so this
// source yields 0 jobs regardless of the terms used.
async function fetchJobs() {
  const allJobs = [];
  let blocked = false;

  for (const keyword of SEARCH_TERMS_COMPACT) {
    try {
      const response = await axios.post(API_URL, {
        filters: {
          opportunity_type: 1,
          oppstatus: 'open'
        },
        keyword,
        page: 1,
        per_page: 50
      }, {
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      const opportunities = response.data?.data?.data || [];
      allJobs.push(...opportunities.map(normalizeJob));
    } catch (error) {
      if (error.response?.status === 403) {
        // Blocked is blocked — stop hammering after the first refusal.
        if (!blocked) problem(`[${SOURCE_NAME}] 403 (blocked) — skipping this run`);
        blocked = true;
        break;
      }
      problem(`[${SOURCE_NAME}] Error (${keyword}):`, error.message);
    }
  }

  const seen = new Set();
  return allJobs.filter(j => {
    if (!j.apply_link || seen.has(j.apply_link)) return false;
    seen.add(j.apply_link);
    return true;
  });
}

function normalizeJob(job) {
  const slug = job.public_url || job.seo_url || job.id;
  return {
    job_title: job.title || '',
    company_name: job.organisation?.name || '',
    location: job.city || job.location || 'India',
    job_type: job.jobDetail?.type || 'Full-time',
    apply_link: `https://unstop.com/job/${slug}`,
    email: '',
    salary: job.stipend ? `${job.stipend.salary || ''}` : 'Not specified',
    posted_date: job.start_date || job.created_at || null,
    source: SOURCE_NAME,
    tags: (job.filters || []).map(f => f.name).filter(Boolean)
  };
}

module.exports = { fetchJobs };
