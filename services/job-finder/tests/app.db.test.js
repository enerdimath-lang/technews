/**
 * Runs the real server against a scratch Postgres database and checks the
 * tracking API, the purge and the access rules. It rewrites the applications
 * table, so it only runs when APP_TEST_DATABASE_URL names a database whose name
 * contains "scratch" or "test". Use a different database from the outbound
 * tests: the two files run at the same time.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const url = process.env.APP_TEST_DATABASE_URL;
const safe = url && /scratch|test/i.test(new URL(url).pathname);

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

/** Plain http, because fetch() will not let a test set Host or Origin. */
function call(port, method, p, body, headers = {}) {
  const raw = body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { ...(raw !== undefined && { 'content-type': 'application/json' }), ...headers } }, res => {
      let d = ''; res.on('data', c => d += c).on('end', () => { let j; try { j = JSON.parse(d); } catch { j = d; } resolve({ status: res.statusCode, body: j, headers: res.headers }); });
    });
    req.on('error', reject); req.end(raw);
  });
}

const backups = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'jobagg-backups-'));
process.env.BACKUP_DIR = backups;
// A recent file, so each server started here does not make its own backup first.
if (safe) fs.writeFileSync(path.join(backups, `${new URL(url).pathname.slice(1)}_2026-01-01_000000.dump`), '');

async function startServer(env = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['src/index.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATABASE_URL: url, PORT: String(port), HOST: '', APP_PASSWORD: '', LOG_LEVEL: 'error', SMTP_HOST: '', IMAP_HOST: '', DIGEST_EMAIL_TO: '', ...env } });
  let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
  const exited = new Promise(r => child.on('exit', code => r(code ?? 'signal')));
  let code; exited.then(c => { code = c; });
  for (const end = Date.now() + 45_000; Date.now() < end && code === undefined;) { // slow only on a busy computer
    const up = await call(port, 'GET', '/health').catch(() => null);
    if (up) break;
    await new Promise(r => setTimeout(r, 150));
  }
  return { port, out: () => out, code: () => code, stop: async () => { child.kill(); await exited; },
    api: (m, p, b, h) => call(port, m, p, b, h) };
}

test('app with a database', { skip: safe ? false : 'set APP_TEST_DATABASE_URL to a scratch database' }, async t => {
  process.env.DATABASE_URL = url; process.env.LOG_LEVEL = 'error';
  const db = require('../src/db');
  await db.init();
  await db.query('TRUNCATE applications CASCADE');
  await require('../src/outbound/index.ts').migrate(); // its tables, on a new database
  await db.query('TRUNCATE source_runs, inbound_messages, outreach_logs, contacts, companies');
  await db.query("DELETE FROM jobs WHERE source = 'QA'");
  // Offset the two id sequences so a mix-up between them cannot go unnoticed.
  await db.query("SELECT setval('applications_id_seq', 900000)");
  let n = 0;
  const job = async (o = {}) => (await db.query(`INSERT INTO jobs (job_title, company_name, apply_link, source, posted_date, fetched_at)
    VALUES ('Email Deliverability Engineer', 'QA Co', $1, 'QA', $2, $3) RETURNING id`,
    [`https://qa.test/${Date.now()}-${n++}`, o.posted ?? new Date(), o.seen ?? new Date()])).rows[0].id;
  const ago = h => new Date(Date.now() - h * 3600_000);

  const exposed = startServer({ HOST: '0.0.0.0' }); // exits before it opens the database, so it can overlap
  const locked = startServer({ APP_PASSWORD: 'correct horse' });
  const s = await startServer();
  t.after(async () => { await s.stop(); await db.query("DELETE FROM jobs WHERE source = 'QA'"); await db.close(); fs.rmSync(backups, { recursive: true, force: true }); });

  await t.test('health reports the database', async () => {
    const r = await s.api('GET', '/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.database, 'ok');
  });

  await t.test('the purge keeps every tracked application and every listing still being seen', async () => {
    const old = { posted: ago(24 * 90), seen: ago(24 * 60) };
    const kept = {};
    for (const st of ['saved', 'applied', 'hr-screening', 'technical-interview', 'offer', 'rejected']) {
      kept[st] = await job(old); await db.createApplication(kept[st], st);
    }
    const live = await job({ posted: ago(24 * 10), seen: new Date() });
    const stale = await job(old), ignored = await job(old);
    await db.createApplication(ignored, 'ignored');
    await db.deleteJobsOlderThanHours(48);
    const left = new Set((await db.query("SELECT id FROM jobs WHERE source = 'QA'")).rows.map(r => r.id));
    for (const [st, id] of Object.entries(kept)) assert.ok(left.has(id), `${st} application was deleted`);
    assert.ok(left.has(live), 'a listing seen today was deleted because it was posted 10 days ago');
    assert.ok(!left.has(stale) && !left.has(ignored), 'stale untracked listings should go');
  });

  await t.test('editing notes does not change status or applied date', async () => {
    const id = await job();
    await s.api('POST', `/api/applications/${id}/applied`, { applied_at: '2026-01-05' });
    const r = await s.api('PATCH', `/api/applications/${id}`, { notes: 'called back' });
    assert.equal(r.body.application.status, 'applied');
    const again = await s.api('PATCH', `/api/applications/${id}/status`, { status: 'applied' });
    assert.equal(again.status, 200);
    const { rows: [a] } = await db.query('SELECT applied_at::date::text AS d, notes FROM applications WHERE job_id = $1', [id]);
    assert.deepEqual(a, { d: '2026-01-05', notes: 'called back' });
  });

  await t.test('marking applied without a date stamps today', async () => {
    const id = await job();
    const r = await s.api('PATCH', `/api/applications/${id}`, { status: 'applied', applied_at: null });
    assert.ok(r.body.application.applied_at);
  });

  await t.test('the detail view returns the application id, not the job id', async () => {
    const id = await job();
    const appId = await db.createApplication(id, 'saved');
    const { body } = await s.api('GET', `/api/applications/${id}/detail`);
    assert.equal(body.application.id, appId);
    assert.equal(body.application.job_id, id);
  });

  await t.test('a job has the same match score on every page', async () => {
    const id = await job();
    await db.query("UPDATE jobs SET description = 'SMTP, DKIM, SPF, DMARC, KumoMTA, bounce processing' WHERE id = $1", [id]);
    await db.createApplication(id, 'saved');
    const { body: list } = await s.api('GET', '/api/applications');
    const { body: detail } = await s.api('GET', `/api/applications/${id}/detail`);
    assert.equal(list.applications.find(a => a.job_id === id).match_score, detail.application.match_score);
  });

  await t.test('jobs can be listed for one profile, scored by that profile', async () => {
    const id = await job();
    await db.query("UPDATE jobs SET job_title = 'Backend Engineer', location = 'Remote', remote = TRUE, description = 'Node.js, TypeScript, Express.js, PostgreSQL, Kafka and REST APIs. 2+ years of experience.' WHERE id = $1", [id]);
    const find = async q => (await s.api('GET', `/api/jobs?hours=48&limit=200${q}`)).body.jobs.find(j => j.id === id);
    assert.equal((await find('')).match_profile_id, 'backend-automation');
    assert.ok((await find('&profile=backend-automation')).match_score >= 70);
    assert.equal(await find('&profile=email-infrastructure&minScore=70'), undefined);
    const q = (await s.api('GET', '/api/jobs/daily-queue?profile=backend-automation')).body.jobs;
    assert.ok(q.length && q.every(j => j.match_profile_id === 'backend-automation'));
  });

  await t.test('weekly numbers follow the status history, and a mis-click does not count', async () => {
    await db.query('TRUNCATE applications CASCADE');
    const [a, b, c] = [await job(), await job(), await job()];
    for (const id of [a, b, c]) await s.api('POST', `/api/applications/${id}/applied`);
    await s.api('PATCH', `/api/applications/${a}/status`, { status: 'interview' });
    await s.api('PATCH', `/api/applications/${a}/status`, { status: 'rejected' });
    await s.api('PATCH', `/api/applications/${b}/status`, { status: 'interview' });
    await s.api('PATCH', `/api/applications/${b}/status`, { status: 'applied' });
    const { weeks } = (await s.api('GET', '/api/insights/weekly?weeks=4')).body;
    assert.equal(weeks.length, 4);
    assert.deepEqual(weeks.map(w => [w.applied, w.replies, w.interviews]), [[0, 0, 0], [0, 0, 0], [0, 0, 0], [3, 1, 1]]);
    assert.equal(new Date(`${weeks[3].week}T00:00Z`).getUTCDay(), 1, 'weeks start on Monday');
  });

  await t.test('Today lists follow-ups until they are done or the application is closed', async () => {
    const id = await job(), later = await job(), closed = await job();
    const put = (j, d) => s.api('POST', `/api/applications/${j}/applied`, { follow_up_date: d });
    await put(id, '2026-01-12'); await put(later, '2999-01-01'); await put(closed, '2026-01-12');
    await s.api('PATCH', `/api/applications/${closed}/status`, { status: 'rejected' });
    let r = (await s.api('GET', '/api/insights/today')).body;
    assert.deepEqual(r.followUps.map(f => [f.job_id, f.follow_up_date]), [[id, '2026-01-12']]);
    assert.ok(r.newMatches.some(m => m.id !== id && m.match_score >= 70) || r.newMatches.length === 0);
    assert.equal(r.outbound.inbox.configured, false);
    await s.api('PATCH', `/api/applications/${id}`, { follow_up_date: null });
    r = (await s.api('GET', '/api/insights/today')).body;
    assert.equal(r.followUps.length, 0);
  });

  await t.test('source health separates working, blocked and empty', async () => {
    const health = require('../src/services/sourceHealth');
    const run = async (name, fn) => { const { jobs, error } = await health.watch(fn); return { name, count: jobs.length, ms: 1, error }; };
    await health.save(new Date(), await Promise.all([run('Remotive', async () => [1, 2]), run('Arbeitnow', async () => { health.problem('[Arbeitnow] Query failed:', 'status 406'); return []; }),
      run('HasJob', async () => []), run('Jobicy', async () => { health.problem('[Jobicy] tag:', 'timeout'); return [1]; })]));
    const by = Object.fromEntries((await s.api('GET', '/api/insights/sources')).body.sources.map(x => [x.name, x]));
    assert.deepEqual(['Remotive', 'Arbeitnow', 'HasJob', 'Jobicy', 'LinkedIn'].map(n => by[n].state), ['ok', 'failing', 'empty', 'partial', 'unchecked']);
    assert.equal(by.Arbeitnow.error, 'Query failed: status 406');
    for (const gone of ['Naukri', 'Indeed', 'Unstop', 'StartupJobs', 'TheMuse']) assert.ok(!by[gone], `${gone} refuses automated access and is not fetched`);
  });

  await t.test('a backup can be restored into a new database, and never over an old one', async () => {
    const id = await job(); await db.createApplication(id, 'offer');
    const r = await s.api('POST', '/api/insights/backups');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const target = `restore_test_${process.pid}`;
    const restore = () => execFileSync(process.execPath, ['src/scripts/restoreBackup.js', r.body.backup.file, target], { cwd: ROOT, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
    try {
      restore();
      assert.throws(restore, /already exists/);
      const { Client } = require('pg');
      const u = new URL(url); u.pathname = `/${target}`;
      const c = new Client({ connectionString: u.href }); await c.connect();
      try { assert.equal((await c.query('SELECT status FROM applications WHERE job_id = $1', [id])).rows[0].status, 'offer'); } finally { await c.end(); }
    } finally { await db.query(`DROP DATABASE IF EXISTS ${target}`); }
  });

  await t.test('bad input gets a 4xx, not a 500', async () => {
    const id = await job();
    const cases = [
      [400, 'POST', '/api/applications/abc/save', {}], [404, 'POST', '/api/applications/99999999/save', {}],
      [400, 'GET', '/api/applications/abc/detail'], [404, 'PATCH', '/api/applications/99999999', { notes: 'x' }],
      [400, 'PATCH', `/api/applications/${id}`, { applied_at: '2026-02-31' }], [400, 'GET', '/api/resume/versions/abc'],
      [400, 'POST', '/api/resume/tailor', { jobId: 'abc' }], [400, 'POST', '/api/jobs/fetch', '{bad json'],
      [400, 'POST', '/api/companies/directory', { name: 'Qa Zz Unique', careers: 'javascript:alert(1)' }],
      [200, 'GET', '/api/applications?limit=abc'], [200, 'GET', '/api/jobs?hours=99999999999&minScore=x'], [200, 'GET', '/api/applications?minScore=x']
    ];
    for (const [want, m, p, b] of cases) assert.equal((await s.api(m, p, b)).status, want, `${m} ${p}`);
    const big = Buffer.concat([Buffer.from('--x\r\nContent-Disposition: form-data; name="resume"; filename="r.exe"\r\n\r\nhi\r\n--x--\r\n')]);
    assert.equal((await s.api('POST', '/api/profile/resume', big, { 'content-type': 'multipart/form-data; boundary=x' })).status, 400);
  });

  await t.test('other websites cannot drive the API', async () => {
    assert.equal((await s.api('POST', '/api/applications/1/skip', undefined, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await s.api('GET', '/api/profile', undefined, { host: 'evil.example' })).status, 403, 'DNS rebinding');
    assert.equal((await s.api('GET', '/api/profile', undefined, { origin: `http://localhost:${s.port}` })).status, 200);
    assert.notEqual((await s.api('POST', '/api/applications/99999999/skip', undefined, { origin: 'http://localhost:5173' })).status, 403, 'the Vite dev server');
  });

  await t.test('APP_PASSWORD protects everything except health and the signed webhook', async () => {
    const p = await locked;
    try {
      const auth = v => ({ authorization: `Basic ${Buffer.from(v).toString('base64')}` });
      assert.equal((await p.api('GET', '/api/profile')).status, 401);
      assert.equal((await p.api('GET', '/')).status, 401);
      assert.equal((await p.api('GET', '/api/profile', undefined, auth('me:wrong'))).status, 401);
      assert.equal((await p.api('GET', '/api/profile', undefined, auth('me:correct horse'))).status, 200);
      assert.equal((await p.api('GET', '/health')).status, 200);
      assert.equal((await p.api('POST', '/api/outbound/webhooks/kumomta', {})).body.error, 'Bad webhook secret');
    } finally { await p.stop(); }
  });

  await t.test('refuses to listen on the network without a password', async () => {
    const p = await exposed;
    try { assert.equal(p.code(), 1); assert.match(p.out(), /APP_PASSWORD/); } finally { await p.stop(); }
  });

  await t.test('restarts cleanly once an extended status is in use', async () => {
    await db.createApplication(await job(), 'recruiter-replied');
    const p = await startServer();
    try {
      assert.equal(p.code(), undefined, p.out().slice(0, 400));
      const id = await job();
      const r = await p.api('POST', `/api/applications/${id}/applied`, { applied_at: '2026-01-05', follow_up_date: '2026-01-12' });
      assert.equal(r.body.application.follow_up_date, '2026-01-12', 'dates must not shift with the timezone');
    } finally { await p.stop(); }
  });
});
