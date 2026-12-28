const { conditionalGet } = require('./_base');

/**
 * Teamtailor exposes a JSON:API-ish feed at <slug>.teamtailor.com/jobs.json.
 * We keep only fields we normalize on; each job has `title` and `apply_url`
 * near the top level, with descriptions under `body`.
 */
async function fetch(company) {
  const url = `https://${company.slug}.teamtailor.com/jobs.json`;
  const { data, notModified } = await conditionalGet(url);
  if (notModified) return { jobs: [], notModified: true };

  const raw = Array.isArray(data?.data) ? data.data : (Array.isArray(data?.jobs) ? data.jobs : []);
  const jobs = raw.map(j => {
    const a = j.attributes || j;
    return {
      external_id: String(j.id || a.id || a.slug || a.apply_url || ''),
      title:       a.title || a.name || '',
      description: a.body || a['body-plain'] || a.description || '',
      location:    a.location || a['location-name'] || '',
      apply_link:  a['apply-url'] || a.apply_url || a.url || '',
      posted_date: a['published-at'] || a.published_at || a['start-date'] || null,
      tags:        [a.department, a.team].filter(Boolean)
    };
  }).filter(j => j.apply_link);
  return { jobs };
}

module.exports = { key: 'teamtailor', displayName: 'Teamtailor', fetch };
