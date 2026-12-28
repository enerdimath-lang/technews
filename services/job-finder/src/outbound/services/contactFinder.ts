import axios from 'axios';
import * as cheerio from 'cheerio';
import db from '../db.ts';
import log from '../lib/log.ts';
import { config } from '../config.ts';
import { cleanEmail, companyDomain } from '../lib/domain.ts';
import { fetchPage, type Page } from '../lib/fetchPage.ts';
import { linkedinUrl } from './importer.ts';

export interface Person { name: string | null; role: string | null; linkedin: string | null; email: string | null; source: 'website' | 'hunter' | 'apollo'; verified?: boolean }
export interface Found { people: Person[]; inbox: string | null; companyLinkedin: string | null }

const TITLE = /\b(co[-\s]?founder|founder|ceo|chief executive|cto|chief technology|head of engineering|vp,? (?:of )?engineering|managing director|owner|president)\b/i;
const NAME = /^\p{Lu}[\p{L}'’.-]+(?:\s+\p{Lu}[\p{L}'’.-]*){1,2}$/u;
const NOT_A_NAME = new Set(('about our team contact privacy terms read learn get sign log the meet join book start chief head founder founders officer engineering ' +
  'technology product marketing sales customer customers company careers blog home pricing ceo cto view more follow us free demo support help open source case ' +
  'studies new york san francisco united states kingdom executive director managing president vice owner partner and of co inc llc ltd policy cookie cookies ' +
  'all rights reserved story mission values leadership people press news docs documentation login platform solutions services resources features ' +
  'group health healthcare labs capital partners ventures market mid global digital media systems software cloud data network university institute bank ' +
  'financial insurance medical clinic hospital care management operations finance studio agency consulting advisors advisor investor investors board').split(' '));
const isName = (s: string) => NAME.test(s) && s.length <= 40 && !s.toLowerCase().split(/\s+/).some(w => NOT_A_NAME.has(w.replace(/[^a-z]/g, '')));
const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * "Co-founder of Strava" on a homepage is a customer's testimonial, not this
 * company's founder. A job title that goes on to name some other organisation is
 * refused, because writing to the wrong person is worse than finding nobody.
 */
export function ownTitle(role: string, company: string, domain: string): boolean {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, m => `\\${m}`);
  const rest = role.replace(new RegExp(`${esc(company)}|${esc(domain)}|${esc(domain.split('.')[0]!)}`, 'gi'), '')
    .replace(/\b(?:head|vp|vice president|director|chief)\s+of\s+(?:engineering|technology|product|staff)\b/gi, '');
  return !/(?:\b(?:of|at|for)\b|[@,])\s*\S/i.test(rest);
}

/** founder/CEO first, then CTO, then engineering leads. */
const rank = (role: string | null) => /founder|ceo|chief executive|owner|president|managing director/i.test(role ?? '') ? 0 : /cto|chief technology/i.test(role ?? '') ? 1 : /engineering/i.test(role ?? '') ? 2 : 3;

// Addresses worth writing to. Legal, billing and no-reply inboxes are not.
const INBOX = /^(hello|hi|hey|info|contact|team|founders?|sales|enquir(?:y|ies)|inquir(?:y|ies)|mail|office|partnerships?)@/;
const NEVER = /^(no-?reply|donotreply|privacy|legal|security|abuse|billing|accounts?|press|media|careers?|jobs|hr|recruit\w*|support|help|admin|webmaster|postmaster|dpo|gdpr|unsubscribe|notifications?)@|@(example\.|sentry\.|wixpress\.|domain\.com$|email\.com$|yourcompany\.)|\.(png|jpe?g|gif|svg|webp)$/;

const personUrl = (href: string | undefined) => { const u = linkedinUrl(href); return u && /linkedin\.com\/in\/[^/?#]+/i.test(u) ? u.split(/[?#]/)[0]! : null; };

/** Founders, public addresses and LinkedIn links found in a company's own pages. */
export function extractContacts(pages: Page[], domain: string, company = domain): Found {
  const people = new Map<string, Person>();
  const emails = new Set<string>();
  let companyLinkedin: string | null = null;
  const add = (name: string | null | undefined, role: string | null, linkedin: string | null) => {
    const n = clean(name ?? '');
    if (!isName(n) || (role && (!ownTitle(role, company, domain) || /founder[-\s]led/i.test(role)))) return;
    const p = people.get(n.toLowerCase()) ?? { name: n, role: null, linkedin: null, email: null, source: 'website' as const };
    p.role ??= role && clean(role).slice(0, 80) || null;
    p.linkedin ??= linkedin;
    people.set(n.toLowerCase(), p);
  };

  for (const [i, { html }] of pages.entries()) {
    const $ = cheerio.load(html);

    // 1. Structured data: the site's own statement of who founded it.
    $('script[type="application/ld+json"]').each((_, s) => {
      const walk = (v: any, role: string | null = null): void => {
        if (Array.isArray(v)) return v.forEach(x => walk(x, role));
        if (!v || typeof v !== 'object') return;
        if (/Person/i.test(String(v['@type'])) && typeof v.name === 'string') {
          const li = [v.sameAs, v.url].flat().map(personUrl).find(Boolean) ?? null;
          const title = typeof v.jobTitle === 'string' ? v.jobTitle : role;
          if (role || TITLE.test(title ?? '')) add(v.name, title, li);
        }
        for (const [k, x] of Object.entries(v)) walk(x, /^founders?$/i.test(k) ? 'Founder' : null);
      };
      try { walk(JSON.parse($(s).text())); } catch { /* invalid JSON-LD is common */ }
    });

    $('script, style, noscript, svg').remove();

    // 2. Team cards: a short job title with a name next to it. Not on the homepage,
    // where a name beside a title is nearly always a customer quote.
    if (i > 0) $('body *').each((_, el) => {
      const own = clean($(el).clone().children().remove().end().text());
      if (!own || own.length > 60 || !TITLE.test(own)) return;
      const inline = own.split(/\s*[,|–—-]\s+/);
      if (inline.length > 1 && isName(inline[0]!)) return add(inline[0], inline.slice(1).join(', '), personUrl($(el).closest(':has(a[href*="linkedin.com/in/"])').find('a[href*="linkedin.com/in/"]').first().attr('href')));
      let card = $(el).parent();
      for (let i = 0; i < 3 && card.length; i++, card = card.parent()) {
        if (clean(card.text()).length > 400) break;
        const name = card.find('h1,h2,h3,h4,h5,h6,strong,b,a,p,span,div,figcaption,dt').toArray()
          .map(n => clean($(n).clone().children().remove().end().text())).find(isName);
        if (name) return add(name, own, personUrl(card.find('a[href*="linkedin.com/in/"]').first().attr('href')));
      }
    });

    // 3. Prose: "founded by Jane Doe and John Roe".
    const body = clean($('body').text());
    for (const m of body.matchAll(/\bfounded (?:in \d{4} )?by (\p{Lu}[\p{L}'’-]+ \p{Lu}[\p{L}'’-]+)(?:,? and (\p{Lu}[\p{L}'’-]+ \p{Lu}[\p{L}'’-]+))?/gu)) { add(m[1], 'Founder', null); add(m[2], 'Founder', null); }

    $('a[href*="linkedin.com/company/"]').each((_, a) => { companyLinkedin ??= linkedinUrl($(a).attr('href'))?.split(/[?#]/)[0] ?? null; });
    $('a[href^="mailto:" i]').each((_, a) => { const e = cleanEmail(decodeURIComponent(($(a).attr('href') ?? '').slice(7).split('?')[0]!)); if (e) emails.add(e); });
    for (const m of body.matchAll(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi)) { const e = cleanEmail(m[0].replace(/\.$/, '')); if (e) emails.add(e); }
  }

  const own = [...emails].filter(e => !NEVER.test(e) && companyDomain(e.split('@')[1]) === domain);
  const list = [...people.values()].sort((a, b) => rank(a.role) - rank(b.role));
  for (const p of list) {
    const first = p.name!.toLowerCase().split(/\s+/)[0]!.normalize('NFD').replace(/[^a-z]/g, '');
    p.email = own.find(e => !INBOX.test(e) && first.length > 1 && e.split('@')[0]!.replace(/[^a-z]/g, '').startsWith(first)) ?? null;
  }
  return { people: list.slice(0, 3), inbox: own.find(e => INBOX.test(e)) ?? null, companyLinkedin };
}

const WANTED = /\/(about|team|contact|company|people|founders|leadership|who-we-are|our-story)(-us)?\/?$/i;
/** The homepage plus up to three of its about, team and contact pages. */
export async function sitePages(home: Page, domain: string): Promise<Page[]> {
  const $ = cheerio.load(home.html), urls = new Set<string>();
  const push = (href: string | undefined) => {
    try {
      const u = new URL(href ?? '', home.url);
      if (/^https?:$/.test(u.protocol) && companyDomain(u.hostname) === domain && WANTED.test(u.pathname)) urls.add(`${u.origin}${u.pathname}`);
    } catch { /* not a link */ }
  };
  $('a[href]').each((_, a) => push($(a).attr('href')));
  for (const p of ['/about', '/team', '/contact']) push(p);
  const more = await Promise.all([...urls].slice(0, 3).map(fetchPage));
  return [home, ...more.filter((p): p is Page => !!p)];
}

const secret = (err: any) => err.response?.data?.errors?.[0]?.details ?? err.response?.data?.error ?? err.message; // never log the key

/** https://hunter.io/api-documentation/v2#domain-search */
export async function fromHunter(domain: string, key = config().hunterKey): Promise<Person[]> {
  if (!key) return [];
  const { data } = await axios.get('https://api.hunter.io/v2/domain-search', {
    timeout: 20_000, headers: { 'X-API-KEY': key }, params: { domain, limit: 10, type: 'personal' } });
  return (data?.data?.emails ?? [])
    .filter((e: any) => e.decision_maker || e.seniority === 'executive' || TITLE.test(e.position ?? ''))
    .sort((a: any, b: any) => rank(a.position) - rank(b.position) || (b.confidence ?? 0) - (a.confidence ?? 0)).slice(0, 3)
    .map((e: any): Person => ({
      name: clean([e.first_name, e.last_name].filter(Boolean).join(' ')) || null, role: e.position ?? null, email: cleanEmail(e.value),
      linkedin: linkedinUrl(e.linkedin && !/linkedin\.com/i.test(e.linkedin) ? `https://www.linkedin.com/in/${e.linkedin}` : e.linkedin),
      source: 'hunter', verified: e.verification?.status === 'valid'
    }));
}

/**
 * https://docs.apollo.io/reference/people-api-search then /people-enrichment.
 * The search is free; revealing one work email costs one Apollo credit, so only
 * the single most senior person per company is revealed.
 */
export async function fromApollo(domain: string, key = config().apolloKey): Promise<Person[]> {
  if (!key) return [];
  const api = axios.create({ baseURL: 'https://api.apollo.io/api/v1', timeout: 20_000, headers: { 'x-api-key': key, 'Cache-Control': 'no-cache' } });
  const { data } = await api.post('/mixed_people/api_search', null, {
    params: { 'q_organization_domains_list[]': domain, 'person_seniorities[]': ['owner', 'founder', 'c_suite', 'head', 'vp'], per_page: 5 } });
  const top = [...(data?.people ?? [])].sort((a: any, b: any) => rank(a.title) - rank(b.title))[0];
  if (!top?.id) return [];
  const { data: m } = await api.post('/people/match', null, { params: { id: top.id } });
  const p = m?.person;
  if (!p) return [];
  return [{ name: clean([p.first_name, p.last_name].filter(Boolean).join(' ')) || null, role: p.title ?? null, email: cleanEmail(p.email),
    linkedin: linkedinUrl(p.linkedin_url), source: 'apollo', verified: p.email_status === 'verified' }];
}

/**
 * Finds decision makers for one company and stores them. Paid lookups run when
 * a key is set; the company's own pages are always read. A company with nobody
 * found still gets a "Founder" placeholder, so there is a note to copy and a
 * LinkedIn search to open.
 */
export async function findContacts(co: { id: string; name: string; domain: string }, home: Page | null): Promise<{ added: number; companyLinkedin: string | null }> {
  const paid: Person[] = [];
  for (const [name, fn] of [['hunter', fromHunter], ['apollo', fromApollo]] as const) {
    try { paid.push(...await fn(co.domain)); }
    catch (err: any) { log.warn({ company: co.domain, source: name, err: secret(err) }, '[outbound] contact lookup failed'); }
  }
  const site = home ? extractContacts(await sitePages(home, co.domain), co.domain, co.name) : { people: [], inbox: null, companyLinkedin: null };
  const seen = new Set<string>();
  const people = [...paid, ...site.people].filter(p => { const k = (p.name ?? p.email ?? '').toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);

  let added = 0;
  const insert = async (p: Person) => {
    const { rowCount } = await db.query(`
      INSERT INTO contacts (company_id, full_name, role_title, email, email_source, email_verified, linkedin_url)
      SELECT $1, $2, $3, $4, CASE WHEN $4::text IS NULL THEN NULL ELSE $5 END, $6, $7
      WHERE NOT EXISTS (SELECT 1 FROM contacts WHERE company_id = $1 AND (lower(full_name) = lower($2) OR lower(email) = $4 OR linkedin_url = $7))
      ON CONFLICT DO NOTHING`, [co.id, p.name, p.role, p.email, p.source, !!(p.email && p.verified), p.linkedin]);
    added += rowCount ?? 0;
  };
  for (const p of people) await insert(p);
  // Fill gaps on people already listed (a CSV import often has a name but no profile link).
  for (const p of people) if (p.name) await db.query(`UPDATE contacts SET linkedin_url = COALESCE(linkedin_url, $3), role_title = COALESCE(role_title, $4)
    WHERE company_id = $1 AND lower(full_name) = lower($2)`, [co.id, p.name, p.linkedin, p.role]);
  if (site.inbox) await insert({ name: null, role: 'General inbox', email: site.inbox, linkedin: null, source: 'website' });
  const { rows: [n] } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM contacts WHERE company_id = $1 AND (full_name IS NOT NULL OR handle IS NOT NULL)`, [co.id]);
  if (!n!.n) await db.query(`INSERT INTO contacts (company_id, role_title) SELECT $1, 'Founder'
    WHERE NOT EXISTS (SELECT 1 FROM contacts WHERE company_id = $1 AND email IS NULL AND full_name IS NULL AND handle IS NULL)`, [co.id]);
  return { added, companyLinkedin: site.companyLinkedin };
}
