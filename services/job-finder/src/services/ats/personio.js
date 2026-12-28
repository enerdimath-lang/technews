const http = require('../../utils/httpClient');
const { stripHtml } = require('./_base');

/**
 * Personio has an XML jobs feed at `<slug>.jobs.personio.com/xml`. If a
 * company opts out we fall back to the HTML careers page (which lists
 * jobs but is harder to parse) — for now we only support the XML feed.
 *
 * Note: XML parsing uses xml2js (already a dep of the project).
 */
const xml2js = require('xml2js');

const parser = new xml2js.Parser({ explicitArray: false, mergeAttrs: true });

async function fetch(company) {
  const url = `https://${company.slug}.jobs.personio.com/xml`;
  const { data } = await http.get(url, { responseType: 'text' });

  let parsed;
  try { parsed = await parser.parseStringPromise(data); }
  catch { return { jobs: [] }; }

  // Personio schema: <workzag-jobs><position>...</position></workzag-jobs>
  const positions = parsed?.['workzag-jobs']?.position || [];
  const arr = Array.isArray(positions) ? positions : [positions];

  const jobs = arr.filter(Boolean).map(j => {
    const descBlocks = j?.jobDescriptions?.jobDescription;
    const descArr    = Array.isArray(descBlocks) ? descBlocks : [descBlocks].filter(Boolean);
    const description = descArr.map(d => stripHtml(d?.value || '')).join('\n\n');
    return {
      external_id: String(j.id || ''),
      title:       j.name || '',
      description,
      location:    [j.office, j.department].filter(Boolean).join(', '),
      apply_link:  `https://${company.slug}.jobs.personio.com/job/${j.id || ''}`,
      posted_date: j.createdAt || null,
      tags:        [j.department].filter(Boolean)
    };
  }).filter(j => j.title);
  return { jobs };
}

module.exports = { key: 'personio', displayName: 'Personio', fetch };
