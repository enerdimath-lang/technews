const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSections } = require('../src/services/resumeSections');
const { tailorForJob } = require('../src/services/resumeTailor');
const { toPdf, toDocx } = require('../src/services/resumeExport');

const RESUME = `ASHA RAO
Backend Engineer
asha@example.test
PROFESSIONAL SUMMARY
Engineer who builds email systems
and REST APIs.
EXPERIENCE
Software Developer
Acme (Remote)   |   Apr 2025 – Present
• Built REST APIs in Node.js.
• Fixed delivery issues with SPF, DKIM, and
DMARC.
Developer Intern
Beta Ltd   |   Jan 2025 – Mar 2025
• Wrote SQL reports.
KEY PROJECTS
Clinic App  |  React, PostgreSQL
• Added role-based access.
TECHNICAL SKILLS
Email: SMTP, KumoMTA
Languages: Java, TypeScript (Node, Deno)
EDUCATION
B.Tech in CS  |  CGPA: 8/10
State College  |  2017 – 2021
CERTIFICATIONS
AWS Practitioner`;

const make = () => tailorForJob({
  masterProfile: { full_name: 'Asha Rao', email: 'asha@example.test', skills: ['AWS SES'], summary: 'Expert in AWS SES', experience: [{ title: 'Email Guru', company: 'Acme', duration: '9 years' }] },
  parsedResume: { sections: parseSections(RESUME), rawText: 'x  •  linkedin.com/in/asharao  •  github.com/asha ' }, job: { id: 1, job_title: 'Email Engineer', company_name: 'Gamma', description: 'KumoMTA and DMARC, Kubernetes' },
  intelligence: { matchedSkills: ['KumoMTA', 'AWS SES'], missingSkills: ['Kubernetes', 'PowerMTA', 'REST API'] }
});

test('resume text is split into sections and wrapped bullets are joined', () => {
  const s = parseSections(RESUME);
  assert.equal(s.summary, 'Engineer who builds email systems and REST APIs.');
  assert.deepEqual(s.experience.map(e => [e.role, e.company, e.dates, e.bullets.length]), [['Software Developer', 'Acme (Remote)', 'Apr 2025 – Present', 2], ['Developer Intern', 'Beta Ltd', 'Jan 2025 – Mar 2025', 1]]);
  assert.equal(s.experience[0].bullets[1], 'Fixed delivery issues with SPF, DKIM, and DMARC.');
  assert.deepEqual(s.skills[1].items, ['Java', 'TypeScript (Node, Deno)']);
  assert.equal(s.education.length, 1);
  assert.deepEqual(s.extra, [{ heading: 'CERTIFICATIONS', lines: ['AWS Practitioner'] }]);
  assert.equal(parseSections('just some text'), null);
});

test('tailoring reorders and never adds a claim the resume does not make', () => {
  const t = make();
  assert.deepEqual(t.skills.groups[0].items, ['KumoMTA', 'SMTP']);
  assert.match(t.experience[0].bullets[0].text, /DMARC/);
  assert.equal(t.experience[0].role, 'Software Developer', 'jobs stay in date order');
  assert.deepEqual(t.skills.missingFromJob, ['AWS SES', 'Kubernetes']);
  const sent = JSON.stringify([t.summary, t.skills.groups, t.experience, t.projects, t.educationLines, t.extra]);
  assert.doesNotMatch(sent, /AWS SES|Email Guru|9 years|Kubernetes/);
});

const flat = s => s.replace(/\s+/g, '');
const MUST = ['linkedin.com/in/asharao', 'github.com/asha', 'Asha Rao', 'Software Developer', 'Apr 2025 – Present', 'SPF, DKIM, and DMARC.', 'Clinic App', 'State College', 'AWS Practitioner', 'KumoMTA, SMTP'];

test('the Word file holds the whole resume as readable text', async () => {
  const { value } = await require('mammoth').extractRawText({ buffer: await toDocx(make()) });
  for (const m of MUST) assert.ok(flat(value).includes(flat(m)), `missing: ${m}`);
});

test('the PDF holds the whole resume as selectable text', async t => {
  let pdf;
  try { pdf = await toPdf(make()); } catch (err) { if (/No browser found/.test(err.message)) return t.skip(err.message); throw err; }
  const { text } = await require('pdf-parse')(Buffer.from(pdf));
  for (const m of MUST) assert.ok(flat(text).includes(flat(m)), `missing: ${m}`);
  assert.doesNotMatch(text, /AWS SES|coverage/i);
});
