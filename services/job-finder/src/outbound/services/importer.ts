import db from '../db.ts';
// @ts-ignore: untyped CommonJS
import csv from '../../utils/csvParser.js';
import { cleanEmail, companyDomain, countryFromDomain, countryOf, headcountFit, isTimezone, timezoneFor } from '../lib/domain.ts';
import { verifyContactMx } from './autoEnricher.ts';

export const SOURCES = ['GitHub_API', 'HackerNews_API', 'ProductHunt_RSS', 'YC_Directory', 'Apollo_CSV', 'Wellfound_CSV', 'YC_CSV', 'Manual'];

export interface Lead {
  company: string; domain: string; source: string; sourceUrl?: string | null; headcount?: string | null; niche?: string | null;
  tags?: string[]; signal?: string | null; country?: string | null; summary?: string | null;
  contact?: {
    name?: string | null; handle?: string | null; profileUrl?: string | null; role?: string | null;
    email?: string | null; linkedin?: string | null; timezone?: string | null;
  };
}

export async function saveLead(l: Lead): Promise<{ companyId: string; newCompany: boolean; newContact: boolean }> {
  const { rows: [co] } = await db.query(`
    INSERT INTO companies (name, domain, source, source_url, headcount_range, headcount_fit, industry_niche, tech_stack_tags, buying_signal, country, website_summary)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11)
    ON CONFLICT (domain) DO UPDATE SET
      country         = COALESCE(companies.country, EXCLUDED.country),
      headcount_range = COALESCE(EXCLUDED.headcount_range, companies.headcount_range),
      headcount_fit   = COALESCE(EXCLUDED.headcount_fit, companies.headcount_fit),
      industry_niche  = COALESCE(companies.industry_niche, EXCLUDED.industry_niche)
    RETURNING id, status, (xmax = 0) AS inserted`,
    [l.company, l.domain, l.source, l.sourceUrl ?? null, l.headcount || null, headcountFit(l.headcount), l.niche || null,
      JSON.stringify(l.tags ?? []), l.signal ?? null, l.country || countryFromDomain(l.domain), l.summary || null]);
  let newContact = false;
  const c = l.contact;
  if (c && (c.name || c.email || c.linkedin || c.handle)) {
    const email = cleanEmail(c.email);
    const { rows } = await db.query<{ id: string }>(`
      INSERT INTO contacts (company_id, full_name, handle, profile_url, role_title, email, email_source, linkedin_url, timezone)
      SELECT $1,$2,$3,$4,$5,$6,CASE WHEN $6::text IS NULL THEN NULL ELSE 'imported' END,$7,$8
      WHERE NOT EXISTS (SELECT 1 FROM contacts WHERE company_id = $1
                          AND (lower(full_name) = lower($2) OR profile_url = $4 OR linkedin_url = $7))
      ON CONFLICT DO NOTHING RETURNING id`,
      [co.id, c.name || null, c.handle || null, c.profileUrl || null, c.role || null, email, linkedinUrl(c.linkedin),
        isTimezone(c.timezone) ? c.timezone : null]);
    newContact = rows.length > 0;
    // A company that is already audited won't pass through the worker again as
    // NEW, so send it back for this contact's pitch and MX check.
    if (rows[0] && !co.inserted) {
      if (co.status === 'AUDITED') await db.query(`UPDATE companies SET status = 'NEW' WHERE id = $1`, [co.id]);
      else if (email) await verifyContactMx(rows[0].id, email);
    }
  }
  return { companyId: co.id, newCompany: co.inserted, newContact };
}

/** Only https linkedin.com links: this value is opened from the dashboard. */
export function linkedinUrl(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`);
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return null;
    u.protocol = 'https:';
    return u.toString();
  } catch { return null; }
}

const pick = (r: Record<string, unknown>, ...keys: string[]): string => {
  for (const k of keys) { const v = r[k]; if (v != null && String(v).trim()) return String(v).trim(); }
  return '';
};

/** One Apollo / Wellfound / YC / hand-made row -> lead. Headers are lower-case. */
export function rowToLead(r: Record<string, unknown>, source: string): Lead | null {
  const email = pick(r, 'email', 'work email', 'email address');
  const domain = companyDomain(pick(r, 'domain', 'website', 'company website', 'url', 'company url', 'company domain')) ??
    companyDomain(email.split('@')[1]);
  if (!domain) return null;
  const name = pick(r, 'full_name', 'full name', 'contact name', 'founder', 'founder name') ||
    [pick(r, 'first name', 'first_name'), pick(r, 'last name', 'last_name')].filter(Boolean).join(' ');
  const signal = pick(r, 'buying_signal');
  return {
    company: pick(r, 'company', 'company name', 'company name for emails', 'account name', 'startup', 'name') || domain,
    domain, source,
    country: countryOf(pick(r, 'country', 'company country', 'hq country', 'location', 'company location', 'headquarters')),
    headcount: pick(r, '# employees', 'employees', 'headcount', 'headcount_range', 'company size', 'team size', 'team_size'),
    niche: pick(r, 'industry', 'industry_niche', 'niche', 'category', 'vertical'),
    tags: pick(r, 'technologies', 'tech_stack', 'tags', 'keywords').split(',').map(s => s.trim()).filter(Boolean).slice(0, 20),
    signal: ['Recent_Launch', 'Hiring_Infra', 'Agency_Partner'].includes(signal) ? signal : null,
    contact: {
      name, role: pick(r, 'title', 'role', 'role_title', 'job title'), email,
      linkedin: pick(r, 'person linkedin url', 'linkedin_url', 'linkedin url', 'linkedin', 'contact linkedin'),
      timezone: pick(r, 'timezone', 'time zone') ||
        timezoneFor(pick(r, 'country', 'company country'), `${pick(r, 'state', 'company state')} ${pick(r, 'city', 'company city', 'location')}`)
    }
  };
}

export async function importRows(rows: Record<string, unknown>[], source: string) {
  const out = { rows: rows.length, companies: 0, contacts: 0, duplicates: 0, skipped: [] as number[] };
  for (const [i, raw] of rows.entries()) {
    const lead = raw && typeof raw === 'object'
      ? rowToLead(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.trim().toLowerCase(), v])), source) : null;
    if (!lead) { out.skipped.push(i + 2); continue; } // +2: header row, 1-based
    const r = await saveLead(lead);
    if (r.newCompany) out.companies++;
    if (r.newContact) out.contacts++;
    if (!r.newCompany && !r.newContact) out.duplicates++;
  }
  return out;
}

export const parseCsv = (text: string): Record<string, string>[] => (csv as any).csvToObjects(text);
