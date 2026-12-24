const { conditionalGet } = require('./_base');

async function fetch(company) {
  const url = `https://api.smartrecruiters.com/v1/companies/${company.slug}/postings?limit=100`;
  const { data, notModified } = await conditionalGet(url);
  if (notModified) return { jobs: [], notModified: true };

  const jobs = (data?.content || []).map(j => ({
    external_id: j.id,
    title:       j.name,
    description: '',
    location:    `${j.location?.city || ''} ${j.location?.country || ''}`.trim(),
    apply_link:  `https://jobs.smartrecruiters.com/${company.slug}/${j.id}`,
    posted_date: j.releasedDate || null,
    tags:        [j.department?.label].filter(Boolean)
  }));
  return { jobs };
}

module.exports = { key: 'smartrecruiters', displayName: 'SmartRecruiters', fetch };
