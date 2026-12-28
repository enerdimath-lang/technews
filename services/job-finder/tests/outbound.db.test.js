/**
 * Scheduler and API tests against a real Postgres and a local SMTP server.
 * They wipe the outbound tables, so they only run when OUTBOUND_TEST_DATABASE_URL
 * points at a scratch database whose name contains "scratch" or "test".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const url = process.env.OUTBOUND_TEST_DATABASE_URL;
const safe = url && /scratch|test/i.test(new URL(url).pathname);

test('outbound with a database', { skip: safe ? false : 'set OUTBOUND_TEST_DATABASE_URL to a scratch database' }, async t => {
  Object.assign(process.env, { DATABASE_URL: url, SMTP_HOST: '127.0.0.1', OUTBOUND_FROM_EMAIL: 'me@outreach.test', OUTBOUND_WEBHOOK_SECRET: 's3cret',
    OUTBOUND_DEFAULT_TIMEZONE: 'Asia/Kolkata', IMAP_HOST: '', OPENAI_API_KEY: '', GEMINI_API_KEY: '', SMTP_USER: '' });
  const { SMTPServer } = require('smtp-server');
  const express = require('express');
  const base = require('../src/db');
  const { router, migrate } = require('../src/outbound/index.ts');
  const S = require('../src/outbound/jobs/emailScheduler.ts');
  const inbox_ = require('../src/outbound/jobs/inboxWatcher.ts');
  const { importRows } = require('../src/outbound/services/importer.ts');

  const inbox = [];
  let rcpt = () => null, dropAfterData = false;
  const smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS', 'AUTH'],
    onRcptTo: (a, _s, cb) => cb(rcpt(a.address)),
    onData: (stream, s, cb) => { let d = ''; stream.on('data', c => d += c).on('end', () => { inbox.push({ to: s.envelope.rcptTo[0].address, raw: d }); if (dropAfterData) for (const c of smtp.connections) c._socket.destroy(); else cb(); }); } });
  smtp.on('error', () => {});
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  process.env.SMTP_PORT = String(smtp.server.address().port);

  await base.init();
  await migrate();
  const app = express().use(express.json()).use(router);
  const web = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const api = async (method, path, body, headers = {}) => {
    const res = await fetch(`http://127.0.0.1:${web.address().port}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  t.after(async () => { web.close(); smtp.close(() => {}); await base.close(); });

  const row = async id => (await base.query('SELECT outreach_stage, do_not_contact, replied_at FROM contacts WHERE id = $1', [id])).rows[0];
  const NOW = new Date('2026-12-22T04:00:00Z'); // Tuesday 09:30 in Kolkata
  const plus = (d, mins) => new Date(d.getTime() + mins * 60_000);
  const reset = async n => {
    inbox.length = 0; rcpt = () => null;
    await base.query('TRUNCATE companies, contacts, outreach_logs, inbound_messages');
    await base.query(`UPDATE user_profile SET full_name = 'Test Sender' WHERE id = 1`);
    await base.query(`UPDATE outbound_state SET paused = FALSE, breaker_open = FALSE, pause_reason = NULL, next_send_at = NULL, breaker_since = '2020-01-01'`);
    const ids = [];
    for (let i = 0; i < n; i++) {
      const c = await base.query(`INSERT INTO companies (name, domain, source, status) VALUES ($1,$2,'Manual','AUDITED') RETURNING id`, [`Co${i}`, `co${i}.example`]);
      ids.push((await base.query(`INSERT INTO contacts (company_id, full_name, email, email_source, email_verified, ai_email_subject, ai_email_body, ai_linkedin_note, ai_followup_dm, created_at)
        VALUES ($1,'Asha Rao',$2,'imported',TRUE,'Subject','Body','Note','Followup', NOW() + $3 * INTERVAL '1 second') RETURNING id`, [c.rows[0].id, `asha@co${i}.example`, i])).rows[0].id);
    }
    return ids;
  };
  const queue = async ids => {
    const r = await api('POST', '/api/outbound/contacts/queue', { ids });
    await base.query(`UPDATE contacts SET email_queued_at = '2020-01-01' WHERE email_queued_at IS NOT NULL`); // before the fake clock
    return r;
  };
  const drain = async (from, n) => { let now = from; const out = []; for (let i = 0; i < n; i++, now = plus(now, 9.1)) out.push(await S.tick(now)); return out; };

  await t.test('sends one email, then waits 4-9 minutes', async () => {
    await queue(await reset(2));
    assert.equal(await S.tick(NOW), 'sent');
    const { rows: [st] } = await base.query('SELECT next_send_at FROM outbound_state');
    const gap = (st.next_send_at - NOW) / 60_000;
    assert.ok(gap >= 4 && gap <= 9, String(gap));
    assert.equal(await S.tick(plus(NOW, 3.9)), 'waiting');
    assert.equal(await S.tick(plus(NOW, 9.1)), 'sent');
    assert.equal(inbox.length, 2);
    assert.match(inbox[0].raw, /reply "no"/);
    assert.match(inbox[0].raw, /List-Unsubscribe/i);
  });

  await t.test('never sends outside the window, while paused, or to unqueued contacts', async () => {
    const ids = await reset(1);
    assert.equal(await S.tick(NOW), 'nothing due');
    await queue(ids);
    assert.equal(await S.tick(new Date('2026-12-22T08:00:00Z')), 'nothing due');
    await S.pause('test');
    assert.equal(await S.tick(NOW), 'paused');
    assert.equal(inbox.length, 0);
  });

  await t.test('stops at 25 a day', async () => {
    const ids = await reset(26);
    await queue(ids);
    await base.query(`INSERT INTO outreach_logs (contact_id, channel, action_type, delivery_status, executed_at) SELECT id, 'EMAIL', 'INITIAL', 'SENT', $2 FROM contacts WHERE id = ANY($1::uuid[])`, [ids.slice(0, 24), NOW]);
    assert.deepEqual(await drain(plus(NOW, 1), 2), ['sent', 'cap reached']);
  });

  await t.test('day-3 and day-7 follow-ups go out once each, threaded, and stop on reply', async () => {
    const [a, b] = await reset(2);
    await queue([a, b]);
    await drain(NOW, 2);
    await S.recordReply(b);
    assert.equal(await S.tick(plus(NOW, 2 * 1440)), 'nothing due');
    const d3 = plus(NOW, 6 * 1440); // next Monday: the 3-day mark fell on a weekday, still owed
    assert.equal(await S.tick(d3), 'sent');
    assert.equal(await S.tick(plus(d3, 10)), 'nothing due');
    const d7 = plus(NOW, 9 * 1440);
    assert.equal(await S.tick(d7), 'sent');
    assert.equal(await S.tick(plus(d7, 7 * 1440)), 'nothing due');
    assert.deepEqual(inbox.map(m => m.to), ['asha@co0.example', 'asha@co1.example', 'asha@co0.example', 'asha@co0.example']);
    assert.match(inbox[2].raw, /Subject: Re: Subject/);
    assert.match(inbox[2].raw, /In-Reply-To: </);
  });

  await t.test('a hard bounce opens the breaker; resuming starts a fresh window', async () => {
    await queue(await reset(3));
    rcpt = a => a === 'asha@co1.example' ? Object.assign(new Error('5.1.1 no such user'), { responseCode: 550 }) : null;
    assert.deepEqual(await drain(NOW, 3), ['sent', 'bounced', 'paused']);
    const s = (await api('GET', '/api/outbound/scheduler')).body;
    assert.equal(s.breaker_open, true);
    assert.match(s.pause_reason, /50\.0%/);
    assert.equal((await api('POST', '/api/outbound/scheduler/resume')).status, 200);
    assert.equal(await S.tick(plus(NOW, 60)), 'sent');
  });

  await t.test('a 4xx is deferred for an hour and does not count as a bounce', async () => {
    await queue(await reset(1));
    rcpt = () => Object.assign(new Error('4.7.1 greylisted'), { responseCode: 451 });
    assert.equal(await S.tick(NOW), 'deferred');
    rcpt = () => null;
    assert.equal(await S.tick(plus(NOW, 10)), 'nothing due');
    assert.equal(await S.tick(plus(NOW, 61)), 'sent');
    assert.equal((await S.bounceStats()).bounced, 0);
  });

  await t.test('an unreachable relay pauses sending and keeps the contact queued', async () => {
    await queue(await reset(1));
    const port = process.env.SMTP_PORT;
    process.env.SMTP_PORT = '1';
    assert.equal(await S.tick(NOW), 'failed');
    process.env.SMTP_PORT = port;
    assert.equal(await S.tick(plus(NOW, 10)), 'paused');
    await S.resume();
    assert.equal(await S.tick(plus(NOW, 10)), 'sent');
  });

  await t.test('an unconfirmed email waits for you: mark it sent, or send it again', async () => {
    const [a, b, c] = await reset(3);
    await queue([a, b, c]);
    // The relay takes the whole message, then drops the line before answering.
    dropAfterData = true;
    for (let i = 0; i < 3; i++) { assert.equal(await S.tick(plus(NOW, i * 10)), 'failed'); await S.resume(); }
    dropAfterData = false;
    assert.equal(await S.tick(plus(NOW, 6 * 1440)), 'nothing due', 'never sent twice by itself');
    const stuck = (await api('GET', '/api/outbound/scheduler')).body.unconfirmed;
    assert.deepEqual(stuck.map(u => u.contact_id), [a, b, c]);
    assert.match(stuck[0].smtp_response, /Outcome unknown/);
    const act = (i, what) => api('POST', `/api/outbound/logs/${stuck[i].id}/${what}`);

    assert.equal((await act(0, 'mark-sent')).status, 200);
    assert.equal((await act(0, 'send-again')).status, 409, 'settled only once');
    assert.equal((await row(a)).outreach_stage, 'EMAIL_SENT');
    assert.equal((await act(1, 'send-again')).status, 200);
    await base.query('UPDATE contacts SET do_not_contact = TRUE WHERE id = $1', [c]);
    assert.equal((await act(2, 'send-again')).status, 409, 'someone who said no is not written to again');
    assert.equal((await act(2, 'mark-sent')).status, 200);

    inbox.length = 0;
    await base.query("UPDATE contacts SET email_queued_at = '2020-01-01' WHERE email_queued_at IS NOT NULL");
    const later = plus(NOW, 6 * 1440);
    assert.deepEqual(await drain(later, 3), ['sent', 'sent', 'nothing due']);
    assert.deepEqual(inbox.map(m => [m.to, /Subject: Re:/.test(m.raw)]).sort(), [['asha@co0.example', true], ['asha@co1.example', false]]);
    assert.equal((await api('GET', '/api/outbound/scheduler')).body.unconfirmed.length, 0);
  });

  await t.test('an email still being sent cannot be settled', async () => {
    const [a] = await reset(1);
    const add = async age => (await base.query(`INSERT INTO outreach_logs (contact_id, channel, action_type, delivery_status, executed_at)
      VALUES ($1,'EMAIL','INITIAL','SENDING', NOW() - $2 * INTERVAL '1 minute') RETURNING id`, [a, age])).rows[0].id;
    const id = await add(1);
    assert.equal((await api('POST', `/api/outbound/logs/${id}/send-again`)).status, 409);
    assert.equal((await api('GET', '/api/outbound/scheduler')).body.unconfirmed.length, 0);
    await base.query("UPDATE outreach_logs SET executed_at = NOW() - INTERVAL '6 minutes' WHERE id = $1", [id]); // the app stopped mid-send
    assert.equal((await api('POST', `/api/outbound/logs/${id}/send-again`)).status, 200);
  });

  await t.test('guessed and unverified addresses cannot be queued until confirmed', async () => {
    const [a, b] = await reset(2);
    await base.query(`UPDATE contacts SET email_source = 'guessed' WHERE id = $1`, [a]);
    await base.query(`UPDATE contacts SET email_verified = FALSE WHERE id = $1`, [b]);
    assert.deepEqual((await queue([a, b])).body, { queued: 0, skipped: 2 });
  });

  await t.test('KumoMTA webhook needs the secret and records bounces', async () => {
    await queue(await reset(1));
    await S.tick(NOW);
    const rec = { type: 'Bounce', recipient: 'asha@co0.example', response: { code: 550, content: 'gone' }, headers: {} };
    assert.equal((await api('POST', '/api/outbound/webhooks/kumomta', rec)).status, 401);
    assert.deepEqual((await api('POST', '/api/outbound/webhooks/kumomta', [rec], { 'x-webhook-secret': 's3cret' })).body, { matched: 1 });
    assert.equal((await api('GET', '/api/outbound/scheduler')).body.breaker_open, true);
  });

  const mail = (o = {}) => Buffer.from([`From: ${o.from ?? 'Asha <asha@co0.example>'}`, 'To: me@outreach.test', `Subject: ${o.subject ?? 'Re: Subject'}`, `Message-ID: ${o.id ?? `<${Math.random()}@co0.example>`}`,
    ...(o.ref ? [`In-Reply-To: ${o.ref}`] : []), ...(o.head ?? []), '', o.text ?? 'Sounds good, call me.'].join('\r\n'));

  await t.test('a reply stops follow-ups, whoever at the company sends it', async () => {
    const [a, b] = await reset(2);
    await queue([a, b]);
    await drain(NOW, 2);
    const id = (await base.query("SELECT smtp_message_id FROM outreach_logs WHERE contact_id = $1", [b])).rows[0].smtp_message_id;
    assert.equal(await inbox_.processMessage(mail({ from: 'boss@co1.example', ref: id }), plus(NOW, 60)), 'REPLY');
    assert.equal((await row(b)).outreach_stage, 'REPLIED');
    assert.deepEqual((await row(b)).replied_at, plus(NOW, 60));
    assert.equal(await inbox_.processMessage(mail(), plus(NOW, 60)), 'REPLY', 'matched by address when the thread is lost');
    assert.equal(await S.tick(plus(NOW, 6 * 1440)), 'nothing due');
  });

  await t.test('"no" blocks the contact; an out-of-office does not stop follow-ups', async () => {
    const [a, b] = await reset(2);
    await queue([a, b]);
    await drain(NOW, 2);
    assert.equal(await inbox_.processMessage(mail({ text: 'No thanks' }), plus(NOW, 60)), 'OPT_OUT');
    assert.equal((await row(a)).do_not_contact, true);
    assert.equal(await inbox_.processMessage(mail({ from: 'asha@co1.example', subject: 'Automatic reply: Subject' }), plus(NOW, 60)), 'AUTO');
    assert.equal(await S.tick(plus(NOW, 6 * 1440)), 'sent');
    assert.equal(inbox.at(-1).to, 'asha@co1.example');
  });

  await t.test('strangers, older mail and our own copies are ignored; a bounce counts', async () => {
    const [a] = await reset(1);
    await queue([a]);
    await S.tick(NOW);
    assert.equal(await inbox_.processMessage(mail({ from: 'friend@home.test' }), plus(NOW, 60)), null);
    assert.equal(await inbox_.processMessage(mail(), plus(NOW, -1440)), null);
    assert.equal(await inbox_.processMessage(mail({ from: 'me@outreach.test' }), plus(NOW, 60)), null);
    assert.equal((await row(a)).outreach_stage, 'EMAIL_SENT');
    const dsn = (action, status) => mail({ from: 'mailer-daemon@mx.test', head: ['MIME-Version: 1.0', 'Content-Type: multipart/report; report-type=delivery-status; boundary=B'],
      text: `--B\r\nContent-Type: message/delivery-status\r\n\r\nFinal-Recipient: rfc822; asha@co0.example\r\nAction: ${action}\r\nStatus: ${status}\r\n\r\n--B--` });
    assert.equal(await inbox_.processMessage(dsn('delayed', '4.4.1'), plus(NOW, 60)), 'DELAYED');
    assert.equal((await S.bounceStats()).bounced, 0);
    assert.equal(await inbox_.processMessage(dsn('failed', '5.1.1'), plus(NOW, 60)), 'BOUNCE');
    assert.equal((await S.bounceStats()).bounced, 1);
  });

  await t.test('follow-ups wait while the inbox cannot be read; first emails still go', async () => {
    const [a, b] = await reset(2);
    await queue([a]);
    await S.tick(NOW);
    Object.assign(process.env, { IMAP_HOST: '127.0.0.1', IMAP_PORT: '1', IMAP_SECURE: 'false', IMAP_USER: 'u', IMAP_PASS: 'p' });
    try {
      const later = plus(NOW, 6 * 1440);
      assert.equal(await S.tick(later), 'nothing due');
      assert.ok((await S.schedulerStatus()).inbox.error);
      await queue([b]);
      assert.equal(await S.tick(later), 'sent');
      assert.equal(inbox.at(-1).to, 'asha@co1.example');
    } finally { process.env.IMAP_HOST = ''; }
  });

  await t.test('LinkedIn: 20 a day, connect leads to a DM 3 days later, email is unaffected', async () => {
    const ids = await reset(23);
    await base.query(`UPDATE companies SET headcount_fit = FALSE WHERE domain = 'co22.example'`);
    let q = (await api('GET', '/api/linkedin/daily-queue')).body;
    assert.equal(q.connects.items.length, 20);
    assert.ok(!q.connects.items.some(i => i.id === ids[22]), 'companies known to be the wrong size are left out');
    assert.equal((await api('POST', `/api/linkedin/${ids[0]}/sent`, { channel: 'LINKEDIN_CONNECT' })).status, 200);
    assert.equal((await api('POST', `/api/linkedin/${ids[0]}/sent`, { channel: 'LINKEDIN_CONNECT' })).status, 409);
    q = (await api('GET', '/api/linkedin/daily-queue')).body;
    assert.equal(q.connects.items.length, 19);
    assert.equal(q.dms.items.length, 0);
    await base.query(`UPDATE contacts SET li_dm_due_at = NOW() WHERE id = $1`, [ids[0]]);
    assert.equal((await api('GET', '/api/linkedin/daily-queue')).body.dms.items[0].id, ids[0]);
    assert.equal((await queue([ids[0]])).body.queued, 1);
  });

  await t.test('import dedupes by domain and API input is validated', async () => {
    await reset(0);
    const row = { Company: 'Acme', Website: 'https://acme-scratch.io', 'First Name': 'Asha', 'Last Name': 'Rao', '# Employees': '18' };
    const first = await importRows([row, { ...row, Website: 'www.acme-scratch.io' }, { Company: 'none' }], 'Apollo_CSV');
    assert.deepEqual(first, { rows: 3, companies: 1, contacts: 1, duplicates: 1, skipped: [4] });
    const list = (await api('GET', '/api/outbound/companies?search=acme%25&size=fit')).body;
    assert.equal(list.total, 0, '% is matched literally');
    assert.equal((await api('GET', '/api/outbound/companies?search=acme&size=fit')).body.total, 1);
    assert.equal((await api('PATCH', '/api/outbound/contacts/nope', {})).status, 400);
    assert.equal((await api('POST', '/api/companies/import', { rows: [] })).status, 400);
    const cid = (await base.query('SELECT id FROM contacts')).rows[0].id;
    assert.equal((await api('PATCH', `/api/outbound/contacts/${cid}`, { ai_linkedin_note: 'x'.repeat(281) })).status, 400);
  });

  await t.test('learning progress survives re-seeding', async () => {
    const l = (await api('GET', '/api/learning')).body;
    assert.equal(l.items.length, 90);
    await api('PATCH', `/api/learning/${l.items[0].id}`, { completed: true, user_notes: 'mine' });
    await migrate();
    const again = (await api('GET', '/api/learning')).body.items[0];
    assert.equal(again.completed, true);
    assert.equal(again.user_notes, 'mine');
    await api('PATCH', `/api/learning/${l.items[0].id}`, { completed: false, user_notes: '' });
  });

  await t.test('an email sent by hand counts today, is never followed up by the scheduler, and comes back as a nudge after 3 days', async () => {
    const [a, b] = await reset(2);
    const sent = id => api('POST', `/api/outbound/contacts/${id}/manual-sent`, { step: 'INITIAL' });
    assert.equal((await api('POST', `/api/outbound/contacts/${a}/manual-sent`, { step: 'BUMP' })).status, 409, 'no follow-up before a first email');
    assert.deepEqual((await sent(a)).body, { sentToday: 1 });
    assert.equal((await sent(a)).status, 409, 'logged once');
    assert.equal((await row(a)).outreach_stage, 'EMAIL_SENT');
    assert.equal((await queue([a])).body.queued, 0, 'not queued for the scheduler as well');
    assert.equal(await S.tick(plus(NOW, 6 * 1440)), 'nothing due', 'the scheduler leaves hand-sent threads alone');
    assert.equal(inbox.length, 0);
    assert.equal((await S.bounceStats()).sent, 0, 'hand-sent mail is outside the bounce breaker');

    let today = (await api('GET', '/api/outbound/today')).body;
    assert.deepEqual([today.emails.done, today.emails.target, today.nudges.length], [1, 15, 0]);
    assert.equal((await api('DELETE', `/api/outbound/contacts/${a}/manual-sent`)).status, 200, 'a mis-tap can be taken back');
    assert.equal((await row(a)).outreach_stage, 'NEW');
    await sent(a); await sent(b);
    await base.query(`UPDATE outreach_logs SET executed_at = NOW() - INTERVAL '4 days' WHERE contact_id = $1`, [a]);
    today = (await api('GET', '/api/outbound/today')).body;
    assert.deepEqual(today.nudges.map(n => n.id), [a]);
    assert.match(today.nudges[0].subject, /^Re: Subject$/);
    assert.match(today.nudges[0].body, /^Hi Asha,\n\n.+\n\nBest,\nTest Sender/);
    assert.equal((await api('DELETE', `/api/outbound/contacts/${a}/manual-sent`)).status, 409, 'only within 10 minutes');
    assert.equal((await api('POST', `/api/outbound/contacts/${a}/manual-sent`, { step: 'BUMP' })).status, 200);
    assert.equal((await api('GET', '/api/outbound/today')).body.nudges.length, 0);
    await base.query(`UPDATE outreach_logs SET executed_at = NOW() - INTERVAL '4 days' WHERE contact_id = $1`, [b]);
    await api('POST', `/api/outbound/contacts/${b}/replied`);
    assert.equal((await api('GET', '/api/outbound/today')).body.nudges.length, 0, 'a reply ends the chase');
  });

  await t.test('the company list carries what a hand-sent outreach needs', async () => {
    await reset(1);
    await base.query(`UPDATE companies SET country = 'United Kingdom', audited_at = NOW(), has_mx = TRUE, has_spf = TRUE, dmarc_policy = 'missing'`);
    await base.query(`UPDATE contacts SET linkedin_url = NULL`);
    const { items: [co] } = (await api('GET', '/api/outbound/companies?region=UK')).body;
    assert.equal(co.audit_line, 'DNS: MX ok, SPF valid, DMARC missing | SEO: homepage not readable');
    assert.match(co.audit_report, /Mini technical health check: co0\.example/);
    assert.equal(co.founder_search_url, 'https://www.linkedin.com/search/results/people/?keywords=Founder%20Co0');
    assert.match(co.contacts[0].gmail_body, /^Body\n\nBest,\nTest Sender/);
    assert.equal(co.contacts[0].open_url, 'https://www.linkedin.com/search/results/people/?keywords=Asha%20Rao%20Co0');
    assert.deepEqual(co.contacts[0].sent, []);
    assert.equal((await api('GET', '/api/outbound/companies?region=US')).body.total, 0);
    assert.equal((await api('GET', '/api/outbound/companies?region=intl&has=unsent')).body.total, 1);
  });

  await t.test('the paid-trial switch redrafts unsent template pitches only', async () => {
    const [a, b] = await reset(2);
    await base.query(`UPDATE contacts SET pitch_source = 'template' WHERE id = $1`, [a]);
    await base.query(`UPDATE contacts SET pitch_source = 'edited' WHERE id = $1`, [b]);
    assert.deepEqual((await api('PUT', '/api/outbound/settings', { offer_trial: false })).body, { offer_trial: false, redrafted: 1 });
    const body = async id => (await base.query('SELECT ai_email_body FROM contacts WHERE id = $1', [id])).rows[0].ai_email_body;
    assert.doesNotMatch(await body(a), /trial/);
    assert.equal(await body(b), 'Body', 'your own edits are never replaced');
    await api('PUT', '/api/outbound/settings', { offer_trial: true });
    assert.match(await body(a), /one-week paid trial/);
    assert.equal((await api('PUT', '/api/outbound/settings', {})).status, 400);
  });

  await t.test('the learning hub: three tracks a day, study time is kept, older lessons show only with progress', async () => {
    let l = (await api('GET', '/api/learning')).body;
    assert.deepEqual(l.tracks, ['FDE_AI_Systems', 'SEO_Marketing', 'KumoMTA_Infra']);
    assert.deepEqual(l.items.slice(0, 3).map(i => [i.day_number, i.track]), [[1, 'FDE_AI_Systems'], [1, 'SEO_Marketing'], [1, 'KumoMTA_Infra']]);
    assert.ok(l.items.every(i => i.summary_notes.length === 5 && i.quiz.options.length === 3 && /youtube\.com/.test(i.video_url)));
    const id = l.items[1].id;
    assert.equal((await api('PATCH', `/api/learning/${id}`, { seconds_spent: 1500 })).body.seconds_spent, 1500);
    assert.equal((await api('PATCH', `/api/learning/${id}`, { user_notes: 'x' })).body.seconds_spent, 1500, 'saving notes keeps the clock');
    const today = (await api('GET', '/api/outbound/today')).body;
    assert.deepEqual([today.day, today.learning.length, today.learning[1].seconds_spent], [1, 3, 1500]);
    // A lesson from the retired track: kept in the table, shown only once it holds something of yours.
    await base.query(`INSERT INTO daily_learning_plan (day_number, track, topic_title, doc_url, practical_task, english_pitch_prompt) VALUES (1,'CRM_Data_Pipelines','Old','https://x.test','t','s') ON CONFLICT DO NOTHING`);
    assert.equal((await api('GET', '/api/learning')).body.items.length, 90);
    await base.query(`UPDATE daily_learning_plan SET user_notes = 'kept' WHERE track = 'CRM_Data_Pipelines' AND day_number = 1`);
    await migrate();
    l = (await api('GET', '/api/learning')).body;
    assert.equal(l.items.length, 91);
    assert.equal(l.items.find(i => i.track === 'CRM_Data_Pipelines').user_notes, 'kept');
    await base.query(`UPDATE daily_learning_plan SET user_notes = '' WHERE track = 'CRM_Data_Pipelines'`);
    await api('PATCH', `/api/learning/${id}`, { seconds_spent: 0, user_notes: '' });
  });
});
