const { conditionalGet } = require('./_base');

async function fetch(company) {
  const url = `https://api.lever.co/v0/postings/${company.slug}?mode=json`;
  const { data, notModified } = await conditionalGet(url);
  if (notModified) return { jobs: [], notModified: true };

  const jobs = (data || []).map(j => ({
    external_id: j.id,
    title:       j.text,
    description: j.descriptionPlain || j.description || '',
    location:    j.categories?.location || '',
    apply_link:  j.hostedUrl || j.applyUrl,
    posted_date: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    tags:        [j.categories?.team, j.categories?.department].filter(Boolean)
  }));
  return { jobs };
}

module.exports = { key: 'lever', displayName: 'Lever', fetch };
