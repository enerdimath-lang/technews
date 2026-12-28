const test = require('node:test');
const assert = require('node:assert/strict');

const { parseExperience, jobExperience } = require('../src/utils/experience');
const { isRightExperienceLevel, filterJobs } = require('../src/utils/filter');
const { matchJob } = require('../src/utils/matcher');
const { boardFromCareerUrl } = require('../src/utils/atsSlug');
const { valueFor } = require('../src/auto-apply/form-filler');
const { toRegExp } = require('../src/auto-apply/smart-filler');
const { toInt, toId } = require('../src/utils/params');
const engine = require('../src/auto-apply/engine');

test('experience: reads requirements and ignores other numbers of years', () => {
  assert.deepEqual(parseExperience('1–3 years of experience'), { min: 1, max: 3 });
  assert.deepEqual(parseExperience("4 - 5 years’ experience in middleware"), { min: 4, max: 5 });
  assert.deepEqual(parseExperience('Background: 7+ years in Platform'), { min: 7, max: null });
  assert.deepEqual(parseExperience('Experience: 2+ YearsEmployment Type'), { min: 2, max: null }, 'scraped text glues words together');
  assert.equal(parseExperience('Founded 20 years ago, we have experience in email'), null);
  assert.equal(parseExperience('You must be 18 years of age. Experience preferred.'), null);
  assert.equal(parseExperience('Our 10 years in business'), null);
  assert.deepEqual(parseExperience('We grew over 10 years. Requires 2 years experience.'), { min: 2, max: 2 });
  assert.deepEqual(jobExperience({ experience: '1-3' }), null);
  assert.deepEqual(jobExperience({ experience: '1-3 yrs', description: '9 years experience' }), { min: 1, max: 3 });
});

test('filter: whole words only', () => {
  for (const t of ['Internal Email Platform Engineer', 'International Email Deliverability Engineer', 'Messaging Engineer II']) assert.ok(isRightExperienceLevel(t), t);
  for (const t of ['Email Engineer Intern', 'Sr. Email Engineer', 'Lead Email Engineer', 'Email Engineer III', 'Email Engineer IV', 'Head of Email']) assert.ok(!isRightExperienceLevel(t), t);
  assert.ok(isRightExperienceLevel('Email Engineer', 'Trusted for 25 years. 2+ years of experience with SMTP.'));
  assert.ok(!isRightExperienceLevel('Email Engineer', '5+ years of experience with SMTP.'));
  // The band is 1 to 3 years: in-band and overlapping ranges stay, 4+ / 5+ / 7+ go.
  for (const ok of ['1-3 years of experience', '2 years of experience', '2+ years of experience', '1+ years of experience in Node.js', '3-5 years of experience']) assert.ok(isRightExperienceLevel('Backend Engineer', ok), ok);
  for (const no of ['4+ years of experience', '5-8 years of experience', '7+ years of experience in backend systems', 'Minimum 6 years of experience']) assert.ok(!isRightExperienceLevel('Backend Engineer', no), no);
  assert.ok(isRightExperienceLevel('Backend Engineer', 'No years stated here.'));
  const job = { job_title: 'Email Deliverability Engineer', tags: ['internet'], apply_link: 'https://x.test/1' };
  assert.equal(filterJobs([job]).length, 1);
  assert.equal(filterJobs([{ ...job, tags: ['internship'] }]).length, 0);
});

test('matcher: an experience range counts as a range', () => {
  const at = experience => matchJob({ job_title: 'Email Deliverability Engineer', experience }).breakdown.experience;
  assert.equal(at('1-3 years'), 8);
  assert.equal(at('6-8 years'), 0);
});

test('career URLs resolve for every supported ATS', () => {
  const b = (u, a) => boardFromCareerUrl(u, a);
  assert.equal(b('https://boards.greenhouse.io/acme', 'greenhouse').slug, 'acme');
  assert.equal(b('https://boards-api.greenhouse.io/v1/boards/acme/jobs', 'greenhouse').slug, 'acme');
  assert.equal(b('https://boards.greenhouse.io/embed/job_board?for=acme', 'greenhouse').slug, 'acme');
  assert.equal(b('https://acme.com/jobs', 'greenhouse'), null, 'not the word "jobs"');
  assert.equal(b('https://jobs.lever.co/acme', 'lever').slug, 'acme');
  assert.equal(b('https://jobs.ashbyhq.com/acme', 'Ashby').slug, 'acme');
  assert.equal(b('https://apply.workable.com/acme/', 'workable').slug, 'acme');
  assert.equal(b('https://careers.smartrecruiters.com/Acme', 'smartrecruiters').slug, 'Acme');
  assert.equal(b('https://acme.teamtailor.com/jobs', 'teamtailor').slug, 'acme');
  assert.equal(b('https://acme.bamboohr.com/careers', 'bamboohr').slug, 'acme');
  assert.equal(b('https://acme.jobs.personio.de/', 'personio').slug, 'acme');
  assert.deepEqual(b('https://acme.wd1.myworkdayjobs.com/en-US/Careers', 'workday'),
    { slug: 'acme/Careers', host: 'acme.wd1.myworkdayjobs.com', tenant: 'acme', siteId: 'Careers' });
  assert.equal(b('nonsense', 'lever'), null);
});

test('form filling never writes the applicant into the wrong field', () => {
  const p = { full_name: 'Asha Rao', email: 'a@x.test', phone: '123', location: 'Pune', linkedin_url: 'li', github_url: 'gh', summary: '' };
  const cases = { full_name: 'Asha Rao', firstName: 'Asha', 'Last Name *': 'Rao', company_name: '', 'Email Address': 'a@x.test', referrer_email: '', username: '',
    'current_city city': 'Pune', cover_letter: '', 'Describe your work experience': '', 'Total experience': '2' };
  for (const [hint, want] of Object.entries(cases)) assert.equal(valueFor(hint, p), want, hint);
  assert.ok(toRegExp('^name$').test('Name *') && !toRegExp('^name$').test('Company name'));
  assert.ok(!toRegExp('^address$').test('Email address') && toRegExp('full name').test('Your Full Name'));
});

test('auto-apply is off unless switched on', async () => {
  delete process.env.AUTO_APPLY_ENABLED;
  assert.equal(engine.isEnabled(), false);
  await engine.run(1); // returns before touching the database, which is not open here
  assert.equal(engine.isRunning(), false);
});

test('a 304 from a job board returns the jobs from last time', async t => {
  const lever = require('../src/services/ats').ADAPTERS.lever;
  const { runAllAts } = require('../src/services/ats');
  const real = lever.fetch; t.after(() => { lever.fetch = real; });
  lever.fetch = async () => ({ jobs: [{ external_id: '1', title: 'Email Deliverability Engineer', description: 'SMTP DKIM SPF DMARC', apply_link: 'https://x.test/1' }] });
  const co = [{ name: 'QA', ats: 'lever', slug: 'qa' }];
  assert.equal((await runAllAts(co, { minSkillScore: 0 })).length, 1);
  lever.fetch = async () => ({ jobs: [], notModified: true });
  assert.equal((await runAllAts(co, { minSkillScore: 0 })).length, 1);
});

test('request numbers never become NaN', () => {
  assert.equal(toInt('abc', 48), 48); assert.equal(toInt('0', 5, 0), 0); assert.equal(toInt('99999999999', 1, 1, 8760), 8760);
  assert.equal(toId('12'), 12); for (const bad of ['0', '-1', 'x', '1e3', '99999999999', undefined]) assert.equal(toId(bad), null);
});
