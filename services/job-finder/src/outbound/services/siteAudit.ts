import * as cheerio from 'cheerio';

/** What the homepage HTML says about itself. Every field is checkable with "view source". */
export interface SeoAudit {
  title: string | null; description: string | null; h1: number; siteName?: string | null;
  canonical: boolean; viewport: boolean; openGraph: boolean; structuredData: boolean; lang: boolean;
}
/** The DNS columns of a company row. null = the lookup failed, which is never reported as a fault. */
export interface DnsFacts { has_mx: boolean | null; has_spf: boolean | null; dmarc_policy: string | null }
type Audited = DnsFacts & { domain: string; seo_audit: SeoAudit | null; audited_at?: string | Date | null };

const text = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function auditSeo(html: string): SeoAudit {
  const $ = cheerio.load(html);
  return {
    title: text($('head title').first().text()) || null,
    description: text($('meta[name="description" i]').attr('content')) || null,
    h1: $('h1').length,
    siteName: text($('meta[property="og:site_name"]').attr('content')).slice(0, 80) || null,
    canonical: !!$('link[rel="canonical" i]').attr('href'),
    viewport: !!$('meta[name="viewport" i]').attr('content'),
    openGraph: !!$('meta[property="og:title"], meta[property="og:image"]').length,
    structuredData: !!$('script[type="application/ld+json"]').length,
    lang: !!$('html').attr('lang')
  };
}

/** Faults first, worst first. Each entry: what is wrong, and the fix. */
export function seoIssues(a: SeoAudit): [finding: string, fix: string][] {
  const out: [string, string][] = [];
  if (!a.title) out.push(['no page title', 'Add a title tag of 50 to 60 characters that names the product and what it does.']);
  if (!a.description) out.push(['no meta description', 'Add a meta description of about 150 characters, so Google has your own words for the search snippet.']);
  if (!a.h1) out.push(['no H1 heading', 'Give the homepage one H1 heading that states what the product is.']);
  if (!a.canonical) out.push(['no canonical tag', 'Add a canonical link tag so tracking and duplicate URLs consolidate onto one page.']);
  if (!a.structuredData) out.push(['no structured data', 'Add Organization JSON-LD so search engines can read the name, logo and profiles.']);
  if (!a.openGraph) out.push(['no Open Graph tags', 'Add og:title and og:image so shared links show a proper preview.']);
  if (a.title && a.title.length > 65) out.push([`title is ${a.title.length} characters`, 'Shorten the title to about 60 characters so it is not cut off in results.']);
  if (!a.viewport) out.push(['no mobile viewport tag', 'Add a viewport meta tag so the page scales on phones.']);
  if (!a.lang) out.push(['no language attribute', 'Set the lang attribute on the html tag.']);
  return out;
}

export const seoScore = (a: SeoAudit): number =>
  (a.title ? (a.title.length <= 65 ? 2 : 1) : 0) + (a.description ? 2 : 0) + (a.h1 ? 1 : 0) +
  Number(a.canonical) + Number(a.viewport) + Number(a.openGraph) + Number(a.structuredData) + Number(a.lang);

export function dnsIssues(d: DnsFacts): [string, string][] {
  const out: [string, string][] = [];
  if (!d.has_mx) return out; // a domain that takes no mail has nothing to fix here
  if (d.dmarc_policy === 'missing') out.push(['DMARC missing', 'Publish a DMARC record at p=none with a reporting address, then move to quarantine once reports are clean.']);
  if (d.has_spf === false) out.push(['SPF missing', 'Publish an SPF record listing the services that send mail for the domain.']);
  if (d.dmarc_policy === 'none') out.push(['DMARC at p=none', 'Move DMARC from p=none to quarantine after checking the aggregate reports.']);
  return out;
}

/** Out of 10, or null when a lookup failed and the score would be a guess. */
export function dnsScore(d: DnsFacts): number | null {
  if (d.has_mx == null || d.has_spf == null || d.dmarc_policy == null) return null;
  return (d.has_mx ? 2 : 0) + (d.has_spf ? 3 : 0) + ({ reject: 5, quarantine: 5, none: 2, missing: 0 }[d.dmarc_policy] ?? 0);
}

const dnsWords = (d: DnsFacts) => [
  d.has_mx == null ? null : d.has_mx ? 'MX ok' : 'no MX',
  d.has_spf == null ? null : d.has_spf ? 'SPF valid' : 'SPF missing',
  d.dmarc_policy == null ? null : d.dmarc_policy === 'missing' ? 'DMARC missing' : `DMARC p=${d.dmarc_policy}`
].filter(Boolean).join(', ') || 'not checked';

/** "DNS: SPF valid, DMARC missing | SEO: no meta description" */
export function auditLine(c: Audited): string {
  const seo = c.seo_audit ? seoIssues(c.seo_audit).slice(0, 2).map(i => i[0]).join(', ') || 'basics in place' : 'homepage not readable';
  return `DNS: ${dnsWords(c)} | SEO: ${seo}`;
}

/** The copy-and-paste mini report. Plain text, so it survives any email client. */
export function auditReport(c: Audited): string {
  const d = dnsScore(c), a = c.seo_audit;
  const fixes = [...dnsIssues(c), ...(a ? seoIssues(a) : [])].slice(0, 2);
  const when = c.audited_at ? new Date(c.audited_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return [
    `Mini technical health check: ${c.domain}`,
    `Email DNS: ${d == null ? 'not scored' : `${d}/10`} (${dnsWords(c)})`,
    a ? `Homepage SEO: ${seoScore(a)}/10 (${[a.title ? `title ${a.title.length} characters` : 'no title', a.description ? 'meta description present' : 'no meta description', `${a.h1} H1`].join(', ')})`
      : 'Homepage SEO: the page could not be read',
    ...(fixes.length ? ['Quick fixes:', ...fixes.map((f, i) => `${i + 1}. ${f[1]}`)] : ['No quick fixes found: the basics are in place.']),
    `Checked${when ? ` on ${when}` : ''} from public DNS records and the homepage HTML.`
  ].join('\n');
}

/** A true sentence fragment for a pitch opener, or null when the homepage basics are fine. */
export function seoHook(domain: string, a: SeoAudit | null): string | null {
  if (!a) return null;
  if (!a.description) return `the ${domain} homepage has no meta description in its HTML, so Google writes its own snippet for your search results`;
  if (!a.title) return `the ${domain} homepage has no title tag in its HTML, which is the first thing a search result shows`;
  if (!a.canonical && !a.structuredData) return `the ${domain} homepage has no canonical tag or structured data, two quick technical SEO wins`;
  return null;
}
