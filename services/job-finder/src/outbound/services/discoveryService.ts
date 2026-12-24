import axios from 'axios';
import log from '../lib/log.ts';
import { config } from '../config.ts';
import db from '../db.ts';
import { companyDomain, countryOf, regionOf } from '../lib/domain.ts';
import { saveLead, type Lead } from './importer.ts';
import { kickWorker } from './autoEnricher.ts';

const GH_KEYWORDS = ['kumomta', 'cold-email', 'smtp-server', 'mcp-server', 'ai-agent', 'n8n', 'zoho-crm'];
const HN_RELEVANT = /\b(b2b|saas|api|sdk|crm|e-?mails?|smtp|outbound|outreach|leads?|sales|marketing|automat\w*|workflows?|agents?|mcp|llm|rag|ai|developers?|devtools?|webhooks?|integrations?|monitoring|observability|etl|pipelines?)\b/i;
const strip = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const rateLimited = (err: any) => [403, 429].includes(err.response?.status);

export async function fromGitHub(): Promise<Lead[]> {
  const token = config().githubToken;
  const gh = axios.create({
    baseURL: 'https://api.github.com', timeout: 15_000,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'job-aggregator', ...(token && { Authorization: `Bearer ${token}` }) }
  });
  const repos = new Map<string, { repo: any; keyword: string }>();
  const since = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
  for (const keyword of GH_KEYWORDS) {
    let data: any;
    try {
      ({ data } = await gh.get('/search/repositories', {
        params: { q: `${keyword} pushed:>${since} stars:2..3000`, sort: 'updated', per_page: 20 } }));
    } catch (err) {
      if (rateLimited(err) && repos.size) break; // use what we have
      throw err;
    }
    for (const repo of data.items) if (!repos.has(repo.owner.login)) repos.set(repo.owner.login, { repo, keyword });
  }
  // 60 requests an hour without a token, so organisations go first.
  const owners = [...repos.values()].sort((a, b) => Number(b.repo.owner.type === 'Organization') - Number(a.repo.owner.type === 'Organization'));
  const leads: Lead[] = [];
  for (const { repo, keyword } of owners.slice(0, token ? 140 : 45)) {
    const isOrg = repo.owner.type === 'Organization';
    // A personal account only counts when its project has a product site.
    if (!isOrg && !companyDomain(repo.homepage)) continue;
    let owner: any;
    try { ({ data: owner } = await gh.get(`/users/${repo.owner.login}`)); }
    catch (err) {
      if (rateLimited(err) && leads.length) break; // keep the leads already found
      throw err;
    }
    const domain = (isOrg && companyDomain(owner.blog)) || companyDomain(repo.homepage);
    if (!domain) continue;
    let person: any = isOrg ? null : owner;
    let role = 'Project owner (GitHub)';
    if (isOrg && token) {
      try {
        const { data: top } = await gh.get(`/repos/${repo.full_name}/contributors`, { params: { per_page: 1 } });
        if (top?.[0]?.type === 'User') { person = (await gh.get(`/users/${top[0].login}`)).data; role = 'Top contributor (GitHub)'; }
      } catch { /* the company is still worth keeping without a contact */ }
    }
    // Public GitHub emails are deliberately not collected: GitHub's terms
    // forbid using its data to send unsolicited email.
    leads.push({
      company: isOrg ? owner.name || owner.login : repo.name, domain, source: 'GitHub_API', sourceUrl: repo.html_url, niche: keyword,
      tags: [repo.language, ...(repo.topics ?? [])].filter(Boolean).slice(0, 12),
      country: countryOf(owner.location),
      contact: person ? { name: /\s/.test(person.name ?? '') ? person.name : null, handle: person.login, profileUrl: person.html_url, role } : undefined
    });
  }
  return leads;
}

export async function fromHackerNews(): Promise<Lead[]> {
  const since = Math.floor(Date.now() / 1000) - 14 * 86400;
  const { data } = await axios.get('https://hn.algolia.com/api/v1/search_by_date', {
    timeout: 15_000, params: { tags: 'show_hn', hitsPerPage: 200, numericFilters: `created_at_i>${since},points>2` } });
  return data.hits.flatMap((h: any): Lead[] => {
    const domain = companyDomain(h.url);
    const title = strip(h.title ?? '').replace(/^Show HN:\s*/i, '');
    if (!domain || !HN_RELEVANT.test(title)) return [];
    const [name, ...rest] = title.split(/\s[–—-]\s|:\s/);
    return [{
      company: name && rest.length && name.length <= 40 ? name.trim() : domain,
      domain, source: 'HackerNews_API', sourceUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
      niche: title.slice(0, 160), signal: 'Recent_Launch',
      contact: { handle: h.author, profileUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(h.author)}`, role: 'Show HN author' }
    }];
  });
}

const YC_RELEVANT = /b2b|saas|developer tools|api|artificial intelligence|\bai\b|marketing|email|sales|crm|e-?commerce|analytics|infrastructure|automation|agency|workflow|customer/i;

/** One YC company record -> lead, or null if it is the wrong size, closed, or outside the target countries. Exported for tests. */
export function ycLead(c: any): (Lead & { rank: number }) | null {
  const domain = companyDomain(c?.website);
  if (!domain || c.status !== 'Active' || !(c.team_size >= 10 && c.team_size <= 25)) return null;
  const country = countryOf(c.all_locations);
  if (!regionOf(country)) return null;
  const about = `${c.industry ?? ''} ${(c.tags ?? []).join(' ')} ${c.one_liner ?? ''}`;
  return {
    company: c.name, domain, source: 'YC_Directory', sourceUrl: c.url ?? null, headcount: String(c.team_size), country,
    niche: [c.one_liner, c.industry].filter(Boolean).join(' · ').slice(0, 160) || null, tags: (c.tags ?? []).slice(0, 12),
    signal: c.isHiring ? 'Hiring_Infra' : null, summary: c.one_liner ?? null,
    rank: (c.isHiring ? 2 : 0) + (YC_RELEVANT.test(about) ? 1 : 0)
  };
}

/**
 * Y Combinator's public company directory, as mirrored daily by the open
 * yc-oss dataset. It is the one free source that states team size and location.
 * Each run adds the 60 best companies not already in the list.
 */
export async function fromYC(): Promise<Lead[]> {
  const { data } = await axios.get('https://yc-oss.github.io/api/companies/all.json', { timeout: 90_000, maxContentLength: 60_000_000 });
  const have = new Set((await db.query<{ domain: string }>('SELECT domain FROM companies')).rows.map(r => r.domain));
  return (data as any[]).map(ycLead).filter((l): l is Lead & { rank: number } => !!l && !have.has(l.domain))
    .sort((a, b) => b.rank - a.rank).slice(0, 60);
}

const FETCHERS: Record<string, () => Promise<Lead[]>> = { yc: fromYC, github: fromGitHub, hackernews: fromHackerNews };
export const discovery = { running: false, finishedAt: null as string | null, results: {} as Record<string, { found: number; added: number; error?: string }> };

/** Starts a sync in the background. Returns false if one is already going. */
export function startDiscovery(sources = Object.keys(FETCHERS)): boolean {
  if (discovery.running) return false;
  discovery.running = true;
  discovery.results = {};
  void Promise.all(sources.filter(s => FETCHERS[s]).map(async s => {
    const r: { found: number; added: number; error?: string } = { found: 0, added: 0 };
    try {
      const leads = await FETCHERS[s]!();
      r.found = leads.length;
      for (const l of leads) if ((await saveLead(l)).newCompany) r.added++;
    } catch (err: any) {
      r.error = rateLimited(err)
        ? (s === 'github' ? 'Rate limited. Try again in an hour, or set GITHUB_TOKEN in .env.' : 'Rate limited. Try again later.') : err.message;
      log.warn({ source: s, err: r.error }, '[outbound] discovery source failed');
    }
    discovery.results[s] = r;
  })).finally(() => {
    discovery.running = false;
    discovery.finishedAt = new Date().toISOString();
    kickWorker();
  });
  return true;
}
