const test = require('node:test');
const assert = require('node:assert/strict');
const { companyDomain, headcountFit, guessEmails, timezoneFor } = require('../src/outbound/lib/domain.ts');
const { inSendWindow, nextWindow } = require('../src/outbound/lib/sendWindow.ts');
const { auditDns, auditHook, parseDmarc } = require('../src/outbound/services/autoEnricher.ts');
const { templatePitch, parsePitch } = require('../src/outbound/services/aiPitchGenerator.ts');
const { rowToLead, linkedinUrl } = require('../src/outbound/services/importer.ts');
const { streak } = require('../src/outbound/routes.ts');
const { LEARNING_PLAN } = require('../src/outbound/seed/learningPlan.ts');

test('companyDomain keeps registrable company domains and drops shared hosts', () => {
  assert.equal(companyDomain('https://console.acme.co.uk/x?y=1'), 'acme.co.uk');
  assert.equal(companyDomain('ACME.com'), 'acme.com');
  for (const bad of ['https://foo.vercel.app', 'https://me.github.io', 'github.com/a/b', '127.0.0.1', 'localhost', '', null, 'not a url']) {
    assert.equal(companyDomain(bad), null, String(bad));
  }
});

test('headcountFit understands ranges, single numbers and unknowns', () => {
  assert.deepEqual(['11-50', '14', '10-20', '1-9', '51-200', '1,200', '500+', '', null].map(headcountFit),
    [true, true, true, false, false, false, false, null, null]);
});

test('guessEmails needs a usable name', () => {
  assert.deepEqual(guessEmails('José García', 'a.com'), ['jose@a.com', 'jose.garcia@a.com']);
  assert.deepEqual(guessEmails(null, 'a.com'), []);
  assert.deepEqual(guessEmails('J Smith', 'a.com'), []);
});

test('send window is Mon-Fri 09:00-11:30 on the recipient clock', () => {
  assert.equal(inSendWindow(new Date('2026-12-22T03:30:00Z'), 'Asia/Kolkata'), true);   // Tue 09:00
  assert.equal(inSendWindow(new Date('2026-12-22T06:00:00Z'), 'Asia/Kolkata'), false);  // Tue 11:30
  assert.equal(inSendWindow(new Date('2026-12-22T03:30:00Z'), 'America/New_York'), false);
  assert.equal(inSendWindow(new Date('2026-12-26T04:00:00Z'), 'Asia/Kolkata'), false);  // Saturday
  assert.equal(nextWindow(new Date('2026-12-25T07:00:00Z'), 'Asia/Kolkata').toISOString(), '2026-12-28T03:30:00.000Z');
  assert.equal(timezoneFor('United States', 'California'), 'America/Los_Angeles');
});

test('a failed DNS lookup is unknown, never reported as missing', async () => {
  const fail = code => async () => { throw Object.assign(new Error(code), { code }); };
  const down = await auditDns('a.com', { resolveMx: async () => [{ exchange: 'aspmx.l.google.com', priority: 1 }], resolveTxt: fail('ESERVFAIL') });
  assert.deepEqual(down, { hasMx: true, mxProvider: 'Google Workspace', hasSpf: null, dmarc: null });
  assert.equal(auditHook('a.com', down), null);
  const none = await auditDns('a.com', { resolveMx: async () => [{ exchange: '', priority: 0 }], resolveTxt: fail('ENODATA') });
  assert.deepEqual(none, { hasMx: false, mxProvider: null, hasSpf: false, dmarc: 'missing' });
});

test('parseDmarc reads p= and is not fooled by sp=', () => {
  assert.equal(parseDmarc(['v=DMARC1; p=none; rua=mailto:x@a.com']), 'none');
  assert.equal(parseDmarc(['v=DMARC1; sp=none; p=reject']), 'reject');
  assert.equal(parseDmarc(['google-site-verification=1']), 'missing');
});

test('template pitch: four sentences, short note, no video claim without a link', () => {
  const base = { company: 'Acme', domain: 'acme.com', niche: null, summary: null, signal: 'Missing_DMARC', first: 'Asha', role: null, sender: 'X', loom: '' };
  for (const hook of [null, auditHook('acme.com', { hasMx: true, mxProvider: null, hasSpf: true, dmarc: 'missing' })]) {
    const p = templatePitch({ ...base, hook });
    assert.ok(p.note.length <= 280);
    assert.doesNotMatch(Object.values(p).join(' '), /walkthrough|undefined|null/);
    const text = p.body.split('\n\n')[1].replace(/acme\.com|Node\.js/g, 'x');
    assert.equal(text.match(/[.?!](\s|$)/g).length, 4, text);
  }
});

test('parsePitch rejects incomplete or placeholder replies', () => {
  const ok = { email_subject: 's', email_body: 'b', linkedin_note: 'word '.repeat(100), followup_dm: 'f' };
  assert.ok(parsePitch(JSON.stringify(ok)).note.length <= 280);
  assert.throws(() => parsePitch(JSON.stringify({ ...ok, email_body: '' })));
  assert.throws(() => parsePitch(JSON.stringify({ ...ok, email_body: 'Hi [Name]' })));
});

test('Apollo rows map to leads; only linkedin.com links survive', () => {
  const l = rowToLead({ 'first name': 'Asha', 'last name': 'Rao', title: 'CTO', company: 'Acme', email: 'Asha@acme.io', website: 'http://www.acme.io',
    '# employees': '18', country: 'India', 'person linkedin url': 'http://www.linkedin.com/in/asha' }, 'Apollo_CSV');
  assert.equal(l.domain, 'acme.io');
  assert.equal(l.contact.name, 'Asha Rao');
  assert.equal(l.contact.timezone, 'Asia/Kolkata');
  assert.equal(linkedinUrl(l.contact.linkedin), 'https://www.linkedin.com/in/asha');
  assert.equal(linkedinUrl('javascript:alert(1)'), null);
  assert.equal(linkedinUrl('https://evil.com/linkedin.com'), null);
  assert.equal(rowToLead({ company: 'No site' }, 'Apollo_CSV'), null);
});

test('streak counts back from today or yesterday', () => {
  assert.equal(streak(['2026-12-22', '2026-12-21', '2026-12-19'], '2026-12-22'), 2);
  assert.equal(streak(['2026-12-21', '2026-12-20'], '2026-12-22'), 2);
  assert.equal(streak(['2026-12-20'], '2026-12-22'), 0);
});

test('the learning plan covers 30 days on all 3 tracks', () => {
  assert.equal(LEARNING_PLAN.length, 90);
  assert.equal(new Set(LEARNING_PLAN.map(l => `${l.day}|${l.track}`)).size, 90);
  assert.ok(LEARNING_PLAN.every(l => l.day >= 1 && l.day <= 30 && l.doc.startsWith('https://') && l.task && l.speak));
});

// ── Career OS: learning hub, discovery, audit and hand-sent outreach ──
const { countryOf, countryFromDomain, regionOf, founderSearchUrl } = require('../src/outbound/lib/domain.ts');
const { auditSeo, auditLine, auditReport, seoHook, seoScore, dnsScore } = require('../src/outbound/services/siteAudit.ts');
const { extractContacts, ownTitle } = require('../src/outbound/services/contactFinder.ts');
const { ycLead } = require('../src/outbound/services/discoveryService.ts');
const { bumpPitch } = require('../src/outbound/services/aiPitchGenerator.ts');
const { TRACKS } = require('../src/outbound/seed/learningPlan.ts');

test('every lesson has five notes, a quiz with one right answer, and links that cannot go dead', () => {
  assert.deepEqual([...TRACKS], ['FDE_AI_Systems', 'SEO_Marketing', 'KumoMTA_Infra']);
  for (const t of TRACKS) assert.equal(LEARNING_PLAN.filter(l => l.track === t).length, 30, t);
  for (const l of LEARNING_PLAN) {
    assert.equal(l.summary.length, 5, l.topic);
    assert.ok(l.summary.every(s => s.length > 40 && s.length < 260 && !/[<>{}]|https?:/.test(s)), l.topic);
    assert.ok(l.quiz.q && l.quiz.why && l.quiz.options.length === 3 && [0, 1, 2].includes(l.quiz.answer), l.topic);
    assert.match(l.video, /^https:\/\/www\.youtube\.com\/results\?search_query=\S+$/);
  }
});

test('countries are read from locations and country domains, and grouped into target regions', () => {
  assert.deepEqual(['London, England, United Kingdom', 'Austin, TX', 'San Francisco, CA, USA; Remote', 'Bengaluru', 'Toronto, ON, Canada', 'Remote', ''].map(countryOf),
    ['United Kingdom', 'United States', 'United States', 'India', 'Canada', null, null]);
  assert.equal(countryFromDomain('acme.co.uk'), 'United Kingdom');
  assert.equal(countryFromDomain('acme.io'), null);
  assert.deepEqual(['Germany', 'Singapore', 'New Zealand', 'Brazil', null].map(regionOf), ['EU', 'SG', 'AU', null, null]);
  assert.equal(founderSearchUrl('Acme & Co'), 'https://www.linkedin.com/search/results/people/?keywords=Founder%20Acme%20%26%20Co');
});

test('the mini audit reports only what the DNS and the homepage show', () => {
  const seo = auditSeo('<html lang="en"><head><title>Acme: email for teams</title><meta name="viewport" content="w"><meta property="og:title" content="x"></head><body><h1>Hi</h1></body></html>');
  assert.deepEqual({ ...seo, siteName: undefined }, { title: 'Acme: email for teams', description: null, h1: 1, canonical: false, viewport: true, openGraph: true, structuredData: false, lang: true, siteName: undefined });
  assert.equal(seoScore(seo), 6);
  const co = { domain: 'acme.com', has_mx: true, has_spf: true, dmarc_policy: 'missing', seo_audit: seo, audited_at: '2026-12-23T00:00:00Z' };
  assert.equal(dnsScore(co), 5);
  assert.equal(auditLine(co), 'DNS: MX ok, SPF valid, DMARC missing | SEO: no meta description, no canonical tag');
  const report = auditReport(co);
  assert.match(report, /Email DNS: 5\/10/);
  assert.match(report, /Homepage SEO: 6\/10/);
  assert.match(report, /1\. Publish a DMARC record[\s\S]*2\. Add a meta description/);
  assert.match(seoHook('acme.com', seo), /no meta description/);
  // A failed lookup is never scored, and an unread homepage is never blamed.
  const unknown = { domain: 'a.com', has_mx: true, has_spf: null, dmarc_policy: null, seo_audit: null };
  assert.equal(dnsScore(unknown), null);
  assert.equal(auditLine(unknown), 'DNS: MX ok | SEO: homepage not readable');
  assert.equal(seoHook('a.com', null), null);
});

test('the contact finder keeps a company\'s own people and refuses testimonial names', () => {
  assert.deepEqual(['Co-founder & CEO', 'Head of Engineering', 'CEO at Acme', 'Co-founder of Strava', 'Founder, NutraBox'].map(r => ownTitle(r, 'Acme', 'acme.com')), [true, true, true, false, false]);
  const home = { url: 'https://acme.com', html: `<body><div><p>Great tool</p><b>Mark Gainey</b><span>Co-founder</span></div><a href="mailto:hello@acme.com">mail</a>
    <a href="https://www.linkedin.com/company/acme/">in</a><p>Acme was founded by Jane Doe in 2020.</p>
    <script type="application/ld+json">{"@type":"Organization","founder":{"@type":"Person","name":"Jane Doe","sameAs":"https://www.linkedin.com/in/janedoe"}}</script></body>` };
  const team = { url: 'https://acme.com/team', html: `<body><div><h3>Asha Rao</h3><p>CTO</p><a href="https://linkedin.com/in/asharao?x=1">in</a></div><div><h3>Bob Lee</h3><p>Founder, Other Co</p></div>
    <div><h3>Radiology Group</h3><p>President</p></div><p>Write to asha@acme.com, privacy@acme.com or someone@gmail.com</p></body>` };
  const found = extractContacts([home, team], 'acme.com', 'Acme');
  assert.deepEqual(found.people.map(p => [p.name, p.role, p.email, p.linkedin]),
    [['Jane Doe', 'Founder', null, 'https://www.linkedin.com/in/janedoe'], ['Asha Rao', 'CTO', 'asha@acme.com', 'https://linkedin.com/in/asharao']]);
  assert.equal(found.inbox, 'hello@acme.com');
  assert.equal(found.companyLinkedin, 'https://www.linkedin.com/company/acme/');
});

test('YC companies are kept only when active, 10 to 25 people and in a target country', () => {
  const yc = { name: 'Acme', website: 'https://www.acme.com', status: 'Active', team_size: 14, all_locations: 'London, England, United Kingdom', isHiring: true, tags: ['B2B'], one_liner: 'APIs', url: 'https://www.ycombinator.com/companies/acme' };
  const lead = ycLead(yc);
  assert.deepEqual([lead.domain, lead.country, lead.headcount, lead.source, lead.rank], ['acme.com', 'United Kingdom', '14', 'YC_Directory', 3]);
  for (const bad of [{ team_size: 60 }, { status: 'Inactive' }, { all_locations: 'Lagos, Nigeria' }, { website: '' }]) assert.equal(ycLead({ ...yc, ...bad }), null);
});

test('the paid-trial switch changes one sentence, and the bump is two lines', () => {
  const base = { company: 'Acme', domain: 'acme.com', niche: null, summary: null, signal: null, hook: null, first: 'Asha', role: null, sender: 'X', loom: '' };
  assert.match(templatePitch({ ...base, trial: true }).body, /one-week paid trial/);
  assert.doesNotMatch(templatePitch({ ...base, trial: false }).body, /trial|notice period/);
  assert.match(templatePitch({ ...base, trial: false }).body, /technical SEO on WordPress and Shopify/);
  const hook = seoHook('acme.com', auditSeo('<html><head><title>Acme</title></head></html>'));
  assert.equal(templatePitch({ ...base, hook }).subject, 'acme.com homepage SEO');
  const bump = bumpPitch({ full_name: 'Asha Rao', company: 'Acme', domain: 'acme.com', ai_email_subject: 'acme.com homepage SEO' });
  assert.equal(bump.subject, 'Re: acme.com homepage SEO');
  assert.equal(bump.body.split('\n').filter(Boolean).length, 2);
});
