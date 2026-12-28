const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
process.env.ROLES_OVERLAY_PATH = path.join(os.tmpdir(), `no-roles-${process.pid}.json`);
delete process.env.ACTIVE_PROFILE;

const profile = require('../src/config/profile');
const { matchJob } = require('../src/utils/matcher');
const { filterJobs } = require('../src/utils/filter');
const { analyzeJob } = require('../src/services/intelligence');

const STACK = 'Node.js, TypeScript, Express.js, PostgreSQL, Kafka and REST APIs on AWS Lambda. 2+ years of experience.';
const job = (job_title, description = STACK) => ({ job_title, description, remote: true, company_name: 'X' });
const inScope = (title, desc) => filterJobs([job(title, desc)], null, { profile: 'backend-automation' }).length === 1;

test('every profile is active and their weights add up to 100', () => {
  assert.deepEqual(profile.active.map(p => p.id), ['email-infrastructure', 'backend-automation', 'fde-ai']);
  assert.equal(profile.id, 'email-infrastructure');
  for (const p of profile.active) assert.equal(Object.values(p.weights).reduce((a, b) => a + b), 100, p.id);
});

test('a job keeps the score of the profile it fits', () => {
  const backend = matchJob(job('Backend Engineer'));
  assert.equal(backend.profileId, 'backend-automation');
  assert.ok(backend.score >= 80, String(backend.score));
  const email = matchJob(job('Email Deliverability Engineer', 'SMTP, SPF, DKIM, DMARC, KumoMTA, deliverability'));
  assert.equal(email.profileId, 'email-infrastructure');
  assert.equal(email.score, matchJob(job('Email Deliverability Engineer', 'SMTP, SPF, DKIM, DMARC, KumoMTA, deliverability'), profile.byId('email-infrastructure')).score);
});

test('backend titles need the right stack', () => {
  for (const t of ['Node.js Developer', 'Backend Engineer', 'Software Developer', 'Full Stack Developer', 'Integration Engineer']) assert.ok(inScope(t), t);
  assert.ok(inScope('Zoho Developer', 'Deluge scripts'));
  assert.ok(inScope('Automation Engineer', 'Build webhooks and Zapier flows'));
  for (const t of ['Java Backend Developer', 'Golang Backend Engineer', '.NET Software Engineer', 'QA Automation Engineer', 'Test Automation Engineer', 'Senior Backend Engineer', 'Desenvolvedor Backend Node.js Sênior', 'Frontend Software Engineer']) assert.ok(!inScope(t), t);
  assert.ok(!inScope('Backend Engineer', 'Go and Kubernetes nodes'));
  assert.ok(!inScope('Automation Engineer', 'PLC wiring'));
});

test('Data Engineering titles are searched and strongly scored in the backend profile', () => {
  const terms = require('../src/config/searchTerms').DATA_ENGINEERING_TERMS;
  assert.deepEqual(terms, ['Data Engineer', 'ETL Engineer', 'Data Pipeline Engineer', 'Analytics Engineer', 'Snowflake', 'SQL ETL', 'Python Data Pipeline']);
  const locations = require('../src/services/linkedin').DATA_ENGINEERING_LOCATIONS;
  assert.deepEqual(locations.map(({ location }) => location), ['India', 'Hyderabad, Telangana, India', 'Bengaluru, Karnataka, India', 'Worldwide']);
  assert.equal(locations[0].params, '&f_WT=2');
  assert.equal(locations[3].params, '&f_WT=2');

  const description = 'Build SQL and PostgreSQL ETL data pipelines, API data ingestion in Python, Snowflake workflows, webhooks and automated reporting. 2+ years of experience.';
  for (const title of ['Data Engineer', 'ETL Engineer', 'Data Pipeline Engineer', 'Analytics Engineer']) assert.ok(inScope(title, description), title);
  const scored = matchJob(job('Data Engineer', description));
  assert.equal(scored.profileId, 'backend-automation');
  assert.ok(scored.score >= 85, String(scored.score));
});

test('the report speaks about the profile that matched', () => {
  const j = job('Backend Engineer');
  const r = analyzeJob(j, matchJob(j));
  assert.equal(r.scoreMax.title, 25);
  assert.doesNotMatch(r.summary, /email/i);
  assert.ok(!r.missingSkills.includes('DKIM'));
});

test('forward deployed and AI implementation roles are in scope for about two years of experience', () => {
  const FDE = 'Work directly with customers to deploy our AI agents: build integrations with REST APIs in Python and TypeScript, write SQL, debug LLM pipelines. 1-3 years of experience.';
  const fde = (t, d = FDE) => filterJobs([job(t, d)], null, { profile: 'fde-ai' }).length === 1;
  for (const t of ['Forward Deployed Engineer', 'Associate Forward Deployed Engineer', 'Junior FDE', 'AI Implementation Engineer', 'Solutions Engineer', 'Technical Implementation Engineer']) assert.ok(fde(t), t);
  for (const t of ['Senior Forward Deployed Engineer', 'Staff Solutions Engineer', 'Sales Engineer', 'SAP Implementation Engineer', 'AI Research Scientist']) assert.ok(!fde(t), t);
  assert.ok(!fde('Solutions Engineer', 'Sell our firewall hardware to enterprise buyers'), 'needs integration work in the posting');
  assert.ok(!fde('Forward Deployed Engineer', FDE.replace('1-3', '7+')), '7+ years is out of reach');
  const m = matchJob(job('Forward Deployed Engineer', FDE));
  assert.equal(m.profileId, 'fde-ai');
  assert.ok(m.score >= 85, String(m.score));
});

test('job cards say where the work can be done and whom to message', () => {
  const { remoteScope, hiringManagerUrl } = require('../src/routes/jobs');
  assert.equal(remoteScope({ remote: true, location: 'Remote' }), 'Remote, open to India');
  assert.equal(remoteScope({ remote: true, location: 'Remote - US', country: 'US' }), 'Remote, US only');
  assert.equal(remoteScope({ remote: false, location: 'Hyderabad (Hybrid)' }), 'India hybrid');
  assert.equal(hiringManagerUrl('Acme Inc'), 'https://www.linkedin.com/search/results/people/?keywords=Acme%20Inc%20(Founder%20OR%20CTO%20OR%20%22Engineering%20Manager%22)');
});
