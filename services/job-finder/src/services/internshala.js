const axios = require('axios');
const cheerio = require('cheerio');

const { problem } = require('./sourceHealth');

const SOURCE_NAME = 'Internshala';
const BASE_URL = 'https://internshala.com';

async function fetchJobs() {
  try {
    // Internshala has no keyword-search API — it filters by category URL path.
    // The email-marketing category is the one that carries Marketing Automation
    // Specialist / Email Marketing Specialist titles (verified live: 200, 53 cards).
    const urls = [
      `${BASE_URL}/jobs/software-development-jobs/`,
      `${BASE_URL}/jobs/web-development-jobs/`,
      `${BASE_URL}/jobs/email-marketing-jobs/`
    ];

    const allJobs = [];

    for (const url of urls) {
      try {
        const response = await axios.get(url, {
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'text/html,application/xhtml+xml'
          }
        });

        const $ = cheerio.load(response.data);
        const isInternship = false;

        // Parse job/internship cards
        const selector = isInternship
          ? '.internship_meta'
          : '.individual_internship, .job-internship-listing';

        $(selector).each((_, el) => {
          try {
            const $el = $(el);
            const title = $el.find('.job-internship-name a, .profile a, h3 a').first().text().trim();
            const company = $el.find('.company-name a, .company_name a, .company_name').first().text().trim();
            const location = $el.find('.locations span, .location_link a, #location_names span').first().text().trim();
            const link = $el.find('.job-internship-name a, .profile a, h3 a').first().attr('href');
            const stipend = $el.find('.stipend, .salary span').first().text().trim();

            if (title && link) {
              allJobs.push({
                job_title: title,
                company_name: company || '',
                location: location || 'India',
                job_type: isInternship ? 'Internship' : 'Full-time',
                apply_link: link.startsWith('http') ? link : `${BASE_URL}${link}`,
                email: '',
                salary: stipend || 'Not specified',
                posted_date: new Date().toISOString(),
                source: SOURCE_NAME,
                tags: isInternship ? ['internship'] : ['job']
              });
            }
          } catch (e) {
            // skip individual card errors
          }
        });
      } catch (e) {
        problem(`[${SOURCE_NAME}] Error fetching ${url}:`, e.message);
      }
    }

    // Deduplicate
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

module.exports = { fetchJobs };
