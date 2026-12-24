const http = require('../../utils/httpClient');
const { stripHtml } = require('./_base');

/**
 * Workday adapter.
 *
 * Workday tenants are per-customer. Each company's board lives at:
 *   https://<company>.wd<N>.myworkdayjobs.com/<siteId>/
 *
 * Job listings come from:
 *   POST https://<host>/wday/cxs/<tenant>/<siteId>/jobs
 *   Body: { appliedFacets: {}, limit: 20, offset: 0, searchText: '' }
 *
 * A company entry must therefore supply THREE fields on top of the standard
 * ats='workday':
 *   host    e.g. "vonage.wd1.myworkdayjobs.com"
 *   tenant  e.g. "vonage"           (usually the same as the sub-sub-domain)
 *   siteId  e.g. "Vonage_Careers"   (the "site" you see in the careers URL)
 *
 * If any of the three is missing, the adapter fails with a clear error and
 * the runner logs + moves on.
 */

const PAGE_SIZE = 20;

async function fetch(company) {
  const { host, tenant, siteId } = company;
  if (!host || !tenant || !siteId) {
    throw new Error('workday adapter needs company.host / .tenant / .siteId');
  }

  const url = `https://${host}/wday/cxs/${tenant}/${siteId}/jobs`;
  const collected = [];

  // Simple page-by-page pull — most email-infra employers have < 200 open roles.
  for (let offset = 0; offset < 500; offset += PAGE_SIZE) {
    const { data } = await http.post(url, {
      appliedFacets: {}, limit: PAGE_SIZE, offset, searchText: ''
    });
    const postings = data?.jobPostings || [];
    if (postings.length === 0) break;
    collected.push(...postings);
    if (postings.length < PAGE_SIZE) break;
  }

  const jobs = collected.map(j => ({
    external_id: String(j.bulletFields?.[0] || j.externalPath || j.title || ''),
    title:       j.title || '',
    description: stripHtml(j.jobDescription || ''),  // sometimes empty on list endpoint
    location:    j.locationsText || j.location || '',
    apply_link:  j.externalPath ? `https://${host}/${siteId}${j.externalPath}` : '',
    posted_date: j.postedOn || null,
    tags:        [j.department].filter(Boolean)
  })).filter(j => j.apply_link);
  return { jobs };
}

module.exports = { key: 'workday', displayName: 'Workday', fetch };
