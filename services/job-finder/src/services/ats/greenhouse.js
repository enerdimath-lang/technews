const { conditionalGet, stripHtml } = require('./_base');

async function fetch(company) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${company.slug}/jobs?content=true`;
  const { data, notModified } = await conditionalGet(url);
  if (notModified) return { jobs: [], notModified: true };

  const jobs = (data?.jobs || []).map(j => ({
    external_id: String(j.id),
    title:       j.title,
    description: stripHtml(j.content),
    location:    j.location?.name || '',
    apply_link:  j.absolute_url,
    posted_date: j.updated_at || j.first_published || null,
    tags:        (j.departments || []).map(d => d.name)
  }));
  return { jobs };
}

module.exports = { key: 'greenhouse', displayName: 'Greenhouse', fetch };
