const axios = require('axios');
const cheerio = require('cheerio');
const pLimit = require('p-limit');
const http = require('../utils/httpClient');
const { SEARCH_TERMS_COMPACT, BACKEND_TERMS_COMPACT, FDE_TERMS_COMPACT, DATA_ENGINEERING_TERMS } = require('../config/searchTerms');
const profile = require('../config/profile');
const { isRightExperienceLevel } = require('../utils/filter');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'LinkedIn';

// LinkedIn's guest search endpoint honours `keywords` — verified live: searching
// "email deliverability" returns "Email Deliverability Engineer @ Route Mobile".
// The old queries (mern stack / react developer / nodejs developer / software
// developer) are what made this source return only generic postings.

// `start` is real pagination on this endpoint — verified live: start=0/25/50 each
// return 10 distinct cards (50 unique postings across 5 pages for one keyword),
// versus the single page this fetcher used to read.
const PAGES = [0, 25, 50];

// Each profile has its own searches and its own share of the description
// fetches, so one cannot use up the other's. LinkedIn starts refusing requests
// when there are many, so the backend searches read one page each.
// The role hunt is not India-only. `location` is an existing parameter of this
// same endpoint and "Worldwide" surfaces roles India-scoped search never sees
// (verified: Senior Email Deliverability Consultant, Director Email Deliverability).
//
// `f_WT=2` is LinkedIn's remote work-type filter — applied to the worldwide pass
// only, so a global search returns roles that are actually reachable from India
// rather than on-site postings in other countries. India keeps its existing
// unfiltered behaviour (on-site roles there are still applicable). This
// preserves the profile's remote preference rather than overriding it; remote
// is still scored on its own axis by the matcher, not forced.
const LOCATIONS = [
  { location: 'India',     params: '' },
  { location: 'Worldwide', params: '&f_WT=2' }
];

const DATA_ENGINEERING_LOCATIONS = [
  { location: 'India', params: '&f_WT=2' },
  { location: 'Hyderabad, Telangana, India', params: '' },
  { location: 'Bengaluru, Karnataka, India', params: '' },
  { location: 'Worldwide', params: '&f_WT=2' }
];

// Keep DE search locations explicit without multiplying every other profile's
// LinkedIn requests by the city and remote passes.
const DATA_ENGINEERING_GROUP = {
  profile: 'backend-automation',
  terms: DATA_ENGINEERING_TERMS,
  locations: DATA_ENGINEERING_LOCATIONS,
  pages: [0],
  details: 40
};

const GROUPS = [
  { profile: 'email-infrastructure', terms: SEARCH_TERMS_COMPACT, pages: PAGES, details: 80 },
  { profile: 'backend-automation', terms: BACKEND_TERMS_COMPACT, pages: [0], details: 40 },
  { profile: 'fde-ai', terms: FDE_TERMS_COMPACT, pages: [0], details: 40 },
  DATA_ENGINEERING_GROUP
].filter(g => profile.byId(g.profile));

// Card markup carries title/company/location but no job description, and the
// matcher needs description text to see deliverability skills. The guest API's
// companion jobPosting endpoint returns the full JD — same API family, verified
// live (200, ~17 KB of markup). Capped + concurrency-limited so we stay polite.
const DETAIL_CONCURRENCY = 3;

async function fetchDescription(applyLink) {
  const idMatch = applyLink.match(/-(\d+)(?:[/?]|$)/);
  if (!idMatch) return '';
  try {
    const res = await http.get(
      `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${idMatch[1]}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'text/html'
        }
      },
      { retries: 1, timeout: 15000 }
    );
    const $ = cheerio.load(res.data);
    return $('.show-more-less-html__markup, .description__text')
      .text()
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 8000);
  } catch {
    return '';   // detail fetch is best-effort — the card still gets stored
  }
}

async function fetchJobs() {
  try {
    const allJobs = [];

    const passes = [];
    for (const group of GROUPS) {
      for (const term of group.terms) {
        for (const loc of group.locations || LOCATIONS) {
          for (const start of group.pages) passes.push({ group, term, loc, start });
        }
      }
    }

    const groupOf = new Map();
    for (const { group, term, loc, start } of passes) {
      const q = encodeURIComponent(term);
      try {
        // LinkedIn public job search (no login required for listing)
        const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${q}`
          + `&location=${encodeURIComponent(loc.location)}${loc.params}`
          + `&f_E=2,3&f_TPR=r604800&start=${start}`;
        const response = await axios.get(url, {
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'text/html'
          }
        });

        const $ = cheerio.load(response.data);

        $('li').each((_, el) => {
          try {
            const $el = $(el);
            const title = $el.find('.base-search-card__title').text().trim();
            const company = $el.find('.base-search-card__subtitle a').text().trim();
            const location = $el.find('.job-search-card__location').text().trim();
            const link = $el.find('a.base-card__full-link').attr('href') || '';
            const date = $el.find('.job-search-card__listdate, .job-search-card__listdate--new').attr('datetime');

            if (title && link) {
              if (!groupOf.has(link.split('?')[0])) groupOf.set(link.split('?')[0], group);
              allJobs.push({
                job_title: title,
                company_name: company || '',
                location: location || loc.location,
                job_type: 'Full-time',
                apply_link: link.split('?')[0], // clean tracking params
                email: '',
                salary: 'Not specified',
                posted_date: date || new Date().toISOString(),
                source: SOURCE_NAME,
                tags: [],
                description: '',
                search_term: term
              });
            }
          } catch (e) {
            // skip individual card errors
          }
        });
      } catch (e) {
        problem(`[${SOURCE_NAME}] Query error (${term} / ${loc.location} / start=${start}):`, e.message);
      }
    }

    // Deduplicate
    const seen = new Set();
    const unique = allJobs.filter(j => {
      if (seen.has(j.apply_link)) return false;
      seen.add(j.apply_link);
      return true;
    });

    // Hydrate descriptions so the matcher can score on real JD text, not titles.
    const limit = pLimit(DETAIL_CONCURRENCY);
    await Promise.all(
      GROUPS.flatMap(g => unique
        .filter(j => groupOf.get(j.apply_link) === g && isRightExperienceLevel(j.job_title)) // the rest is filtered out later anyway
        .slice(0, g.details)).map(j =>
        limit(async () => { j.description = await fetchDescription(j.apply_link); })
      )
    );

    return unique;
  } catch (error) {
    problem(`[${SOURCE_NAME}] Error:`, error.message);
    return [];
  }
}

module.exports = { fetchJobs, DATA_ENGINEERING_LOCATIONS };
