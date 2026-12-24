const http = require('../../utils/httpClient');

/**
 * Workable's public API is POST, so ETag caching rarely applies. We iterate
 * pagination via the API's `since_id` cursor style — but the base endpoint
 * returns up to 100 postings by default and that's enough for our use.
 */
async function fetch(company) {
  const url = `https://apply.workable.com/api/v3/accounts/${company.slug}/jobs`;
  const { data } = await http.post(url, { query: '', location: [] });

  const jobs = (data?.results || []).map(j => ({
    external_id: j.shortcode || j.id,
    title:       j.title,
    description: j.description || '',
    location:    j.location?.city || j.location?.country || '',
    apply_link:  `https://apply.workable.com/${company.slug}/j/${j.shortcode}/`,
    posted_date: j.published || null,
    tags:        [j.department].filter(Boolean)
  }));
  return { jobs };
}

module.exports = { key: 'workable', displayName: 'Workable', fetch };
