const { conditionalGet } = require('./_base');

async function fetch(company) {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${company.slug}`;
  const { data, notModified } = await conditionalGet(url);
  if (notModified) return { jobs: [], notModified: true };

  const jobs = (data?.jobs || []).map(j => ({
    external_id: j.id,
    title:       j.title,
    description: j.descriptionPlain || '',
    location:    j.location || '',
    apply_link:  j.jobUrl || j.applyUrl,
    posted_date: j.publishedAt || null,
    tags:        [j.department, j.team].filter(Boolean)
  }));
  return { jobs };
}

module.exports = { key: 'ashby', displayName: 'Ashby', fetch };
