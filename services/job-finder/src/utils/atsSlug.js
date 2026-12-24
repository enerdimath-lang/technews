/**
 * Work out which board a public career URL points at. Used when wiring
 * tracked_companies rows into the CompanyPortals fetcher — the adapters take a
 * slug (Workday: host, tenant and site), not the full career page URL.
 *
 * Returns null when the URL is not on one of the supported ATSes, e.g.
 * ats=custom, or a Greenhouse board embedded on company.com/jobs.
 */

// Boards that put the slug in the first path segment …
const PATH_HOSTS = {
  greenhouse: 'greenhouse.io', lever: 'lever.co', ashby: 'ashbyhq.com',
  smartrecruiters: 'smartrecruiters.com', workable: 'workable.com'
};
// … and boards that put it in the subdomain: SLUG.teamtailor.com
const SUBDOMAIN_HOSTS = { teamtailor: '.teamtailor.com', bamboohr: '.bamboohr.com', personio: '.jobs.personio.' };

function boardFromCareerUrl(url, ats) {
  const a = String(ats || '').toLowerCase().trim();
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (a === 'workday') {
    // acme.wd1.myworkdayjobs.com/en-US/Careers → site is the first non-locale segment
    if (!host.endsWith('.myworkdayjobs.com')) return null;
    const siteId = segments.find(s => !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(s));
    const tenant = host.split('.')[0];
    return siteId ? { slug: `${tenant}/${siteId}`, host, tenant, siteId } : null;
  }

  let slug = null;
  if (SUBDOMAIN_HOSTS[a]) {
    const at = host.indexOf(SUBDOMAIN_HOSTS[a]);
    slug = at > 0 ? host.slice(0, at) : null;
  } else if (PATH_HOSTS[a] && (host === PATH_HOSTS[a] || host.endsWith(`.${PATH_HOSTS[a]}`))) {
    // boards-api.greenhouse.io/v1/boards/SLUG/jobs, boards.greenhouse.io/embed/job_board?for=SLUG
    if (host.startsWith('boards-api.')) slug = segments[2];
    else if (segments[0] === 'embed') slug = parsed.searchParams.get('for');
    else slug = segments[0];
  }
  return slug ? { slug } : null;
}

module.exports = { boardFromCareerUrl };
