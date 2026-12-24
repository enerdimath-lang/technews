import dns from 'node:dns/promises';
import db from '../db.ts';
import log from '../lib/log.ts';
import { countryFromDomain, guessEmails } from '../lib/domain.ts';
import { fetchPage } from '../lib/fetchPage.ts';
import { auditSeo, seoHook, type SeoAudit } from './siteAudit.ts';
import { findContacts } from './contactFinder.ts';
import { generateForContact } from './aiPitchGenerator.ts';

export type DmarcPolicy = 'none' | 'quarantine' | 'reject' | 'missing';
export interface DnsAudit {
  hasMx: boolean | null;
  mxProvider: string | null;
  hasSpf: boolean | null;
  dmarc: DmarcPolicy | null;
}

/** "No such record" is an answer; a timeout or SERVFAIL is not. */
const ABSENT = new Set(['ENODATA', 'ENOTFOUND']);
async function lookup<T>(fn: () => Promise<T[]>): Promise<T[] | null> {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); }
    catch (err: any) {
      if (ABSENT.has(err.code)) return [];
      if (attempt === 1) return null;
    }
  }
}

const PROVIDERS: [RegExp, string][] = [
  [/google(mail)?\.com$/, 'Google Workspace'], [/outlook\.com$/, 'Microsoft 365'], [/zoho/, 'Zoho Mail'],
  [/protonmail\.ch$/, 'Proton Mail'], [/messagingengine\.com$/, 'Fastmail'], [/pphosted\.com$/, 'Proofpoint'],
  [/mimecast/, 'Mimecast'], [/mx\.cloudflare\.net$/, 'Cloudflare Routing'], [/amazonaws\.com$/, 'Amazon SES'],
  [/secureserver\.net$/, 'GoDaddy'], [/privateemail\.com$/, 'Namecheap'], [/improvmx/, 'ImprovMX'],
  [/icloud\.com$/, 'iCloud Mail'], [/titan\.email$/, 'Titan'], [/yandex/, 'Yandex']
];

export function parseDmarc(records: string[]): DmarcPolicy {
  const rec = records.find(r => /^v\s*=\s*DMARC1/i.test(r));
  const p = rec?.match(/;\s*p\s*=\s*(none|quarantine|reject)/i)?.[1]?.toLowerCase();
  return (p as DmarcPolicy) ?? 'missing';
}

export async function auditDns(domain: string, r: Pick<typeof dns, 'resolveMx' | 'resolveTxt'> = dns): Promise<DnsAudit> {
  const [mx, txt, dmarc] = await Promise.all([
    lookup(() => r.resolveMx(domain)),
    lookup(() => r.resolveTxt(domain)),
    lookup(() => r.resolveTxt(`_dmarc.${domain}`))
  ]);
  // RFC 7505 null MX: a single empty exchange means "this domain takes no mail".
  const hosts = mx?.filter(m => m.exchange && m.exchange !== '.').sort((a, b) => a.priority - b.priority);
  const top = hosts?.[0]?.exchange.toLowerCase().replace(/\.$/, '');
  return {
    hasMx: hosts ? hosts.length > 0 : null,
    mxProvider: top ? PROVIDERS.find(([re]) => re.test(top))?.[1] ?? top : null,
    hasSpf: txt ? txt.some(t => /^v=spf1(\s|$)/i.test(t.join(''))) : null,
    dmarc: dmarc ? parseDmarc(dmarc.map(t => t.join(''))) : null
  };
}

/** A true, checkable sentence fragment. Recipients can verify it with one dig. */
export function auditHook(domain: string, a: DnsAudit): string | null {
  if (!a.hasMx) return null;
  if (a.dmarc === 'missing') return `${domain} has no DMARC record, which Gmail and Yahoo require from bulk senders and which leaves the domain easy to spoof`;
  if (a.hasSpf === false) return `${domain} has no SPF record on its root domain, so receivers can't tell which servers may send for it`;
  if (a.dmarc === 'none') return `${domain} still has DMARC at p=none, which reports on spoofed mail but doesn't ask receivers to quarantine or reject it`;
  return null;
}

/** "Acme | Email for teams" from the homepage title and description. */
export function siteSummary(seo: SeoAudit | null): string | null {
  return [seo?.title, seo?.description].filter(Boolean).join(' | ').slice(0, 600) || null;
}

/**
 * Audits one company: DNS, homepage SEO, country, contacts, then a draft for
 * every contact. `contacts: true` repeats the contact search, which otherwise
 * runs once per company (the paid lookups cost credits).
 */
export async function enrichCompany(id: string, opts: { pitches?: boolean; contacts?: boolean } = {}): Promise<void> {
  const { rows: [co] } = await db.query('SELECT * FROM companies WHERE id = $1', [id]);
  if (!co) return;
  const [audit, home] = await Promise.all([auditDns(co.domain), fetchPage(`https://${co.domain}`)]);
  const seo = home ? auditSeo(home.html) : null;
  const summary = siteSummary(seo);
  const signal = audit.hasMx && audit.dmarc === 'missing' ? 'Missing_DMARC'
    : audit.hasMx && audit.hasSpf === false ? 'No_SPF'
    : /\bagency\b/i.test(`${co.industry_niche ?? ''} ${summary ?? ''}`) ? 'Agency_Partner' : null;

  if (co.name === co.domain && seo?.siteName) co.name = seo.siteName; // a company added by its address alone
  let found: { companyLinkedin: string | null } | null = null;
  if (opts.contacts || !co.contacts_checked_at) {
    try { found = await findContacts(co, home); }
    catch (err: any) { log.warn({ company: co.domain, err: err.message }, '[outbound] contact search failed'); }
  }

  await db.query(`
    UPDATE companies SET name = CASE WHEN name = domain AND $13::text IS NOT NULL THEN $13 ELSE name END, has_mx = $2, mx_provider = $3, has_spf = $4, dmarc_policy = $5, dns_audit_hook = $6,
      website_summary = COALESCE($7, website_summary), seo_audit = COALESCE($9::jsonb, seo_audit),
      country = COALESCE(country, $10), linkedin_url = COALESCE(linkedin_url, $11),
      contacts_checked_at = CASE WHEN $12 THEN NOW() ELSE contacts_checked_at END,
      -- A launch or hiring signal from discovery outranks what DNS shows.
      buying_signal = CASE WHEN buying_signal IN ('Recent_Launch','Hiring_Infra') THEN buying_signal ELSE $8 END,
      audited_at = NOW(), status = CASE WHEN status = 'NEW' THEN 'AUDITED' ELSE status END
    WHERE id = $1`,
    [id, audit.hasMx, audit.mxProvider, audit.hasSpf, audit.dmarc, auditHook(co.domain, audit) ?? seoHook(co.domain, seo), summary, signal,
      seo && JSON.stringify(seo), countryFromDomain(co.domain), found?.companyLinkedin ?? null, !!found, seo?.siteName ?? null]);

  const { rows: contacts } = await db.query('SELECT * FROM contacts WHERE company_id = $1', [id]);
  for (const c of contacts) {
    if (!c.email && audit.hasMx) {
      const [guess] = guessEmails(c.full_name, co.domain);
      if (guess) await db.query(`
        UPDATE contacts SET email = $2, email_source = 'guessed', email_verified = TRUE
        WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM contacts WHERE lower(email) = $2)`, [c.id, guess]);
    } else if (c.email && audit.hasMx !== null && !(c.email_verified && /hunter|apollo/.test(c.email_source ?? ''))) {
      await verifyContactMx(c.id, c.email, co.domain, audit.hasMx);
    }
    if (opts.pitches !== false && !c.ai_email_body) await generateForContact(c.id);
  }
}

/** Contacts can use a different mail domain than the company's website. */
export async function verifyContactMx(contactId: string, email: string, knownDomain?: string, knownMx?: boolean): Promise<void> {
  const domain = email.split('@')[1]!;
  const ok = domain === knownDomain ? knownMx : (await auditDns(domain)).hasMx;
  if (ok === null || ok === undefined) return;
  await db.query('UPDATE contacts SET email_verified = $2 WHERE id = $1', [contactId, ok]);
}

// ── Background worker: drains every company still in NEW ──
export const worker = { running: false, done: 0, total: 0, failed: 0 };
let again = false;

export function kickWorker(): void {
  if (worker.running) { again = true; return; }
  worker.running = true;
  void drain().catch(err => log.error({ err: err.message }, '[outbound] enrichment worker failed'))
    .finally(() => { worker.running = false; if (again) { again = false; kickWorker(); } });
}

async function drain(): Promise<void> {
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM companies WHERE status = 'NEW' ORDER BY created_at`);
  Object.assign(worker, { done: 0, failed: 0, total: rows.length });
  const queue = [...rows];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      try { await enrichCompany(c.id); }
      catch (err: any) { worker.failed++; log.warn({ id: c.id, err: err.message }, '[outbound] enrichment failed'); }
      worker.done++;
    }
  }));
}
