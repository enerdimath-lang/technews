const axios = require('axios');

const { SEARCH_TERMS_COMPACT } = require('../config/searchTerms');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Naukri';

// Only the `keyword` values change — the endpoint and its params are unchanged.
// NOTE: Naukri's jobapi currently answers 406 to this client for every keyword,
// so this source yields 0 jobs regardless; the terms are corrected so the
// source searches the right thing whenever the API accepts us again.
async function fetchJobs() {
  try {
    // Naukri has a public API that returns job listings
    const queries = SEARCH_TERMS_COMPACT.map(t => encodeURIComponent(t.replace(/\s+/g, '-')));
    const allJobs = [];

    for (const q of queries) {
      try {
        const url = `https://www.naukri.com/jobapi/v3/search?noOfResults=20&urlType=search_by_keyword&searchType=adv&keyword=${q}&pageNo=1&experience=1&sort=date`;
        const response = await axios.get(url, {
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'application/json',
            'systemid': 'Starter',
            'appid': '109',
            'gid': 'LOCATION,INDUSTRY,EDUCATION,FAREA_ROLE'
          }
        });

        const jobs = response.data?.jobDetails || [];
        allJobs.push(...jobs.map(normalizeJob));
      } catch (e) {
        problem(`[${SOURCE_NAME}] Query failed:`, e.message);
      }
    }

    // Deduplicate
    const seen = new Set();
    return allJobs.filter(j => {
      if (!j.apply_link || seen.has(j.apply_link)) return false;
      seen.add(j.apply_link);
      return true;
    });
  } catch (error) {
    problem(`[${SOURCE_NAME}] Error:`, error.message);
    return [];
  }
}

function normalizeJob(job) {
  const jdUrl = job.jdURL || '';
  return {
    job_title: job.title || '',
    company_name: job.companyName || '',
    location: Array.isArray(job.placeholders)
      ? (job.placeholders.find(p => p.type === 'location')?.label || 'India')
      : (job.location || 'India'),
    job_type: job.jobType || 'Full-time',
    apply_link: jdUrl.startsWith('http') ? jdUrl : `https://www.naukri.com${jdUrl}`,
    email: '',
    salary: job.placeholders?.find(p => p.type === 'salary')?.label || 'Not specified',
    posted_date: job.createdDate || job.footerPlaceholderLabel || null,
    source: SOURCE_NAME,
    tags: (job.tagsAndSkills || '').split(',').map(s => s.trim()).filter(Boolean)
  };
}

module.exports = { fetchJobs };
