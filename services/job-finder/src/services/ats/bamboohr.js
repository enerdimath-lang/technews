const { conditionalGet } = require('./_base');

/**
 * BambooHR: <slug>.bamboohr.com/jobs/embed2.php?json=1 returns
 *   { result: [ { id, jobOpeningName, departmentLabel, location: {city,state,...} } ] }
 */
async function fetch(company) {
  const url = `https://${company.slug}.bamboohr.com/jobs/embed2.php?json=1`;
  const { data, notModified } = await conditionalGet(url);
  if (notModified) return { jobs: [], notModified: true };

  const raw = data?.result || data?.items || [];
  const jobs = raw.map(j => ({
    external_id: String(j.id || j.jobOpeningID || ''),
    title:       j.jobOpeningName || j.title || '',
    description: '', // BambooHR embed doesn't include description; job page has it
    location:    [j.location?.city, j.location?.state, j.location?.country].filter(Boolean).join(', '),
    apply_link:  `https://${company.slug}.bamboohr.com/careers/${j.id || ''}`,
    posted_date: j.datePosted || j.postingDate || null,
    tags:        [j.departmentLabel].filter(Boolean)
  })).filter(j => j.title);
  return { jobs };
}

module.exports = { key: 'bamboohr', displayName: 'BambooHR', fetch };
