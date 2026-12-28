const test = require('node:test');
const assert = require('node:assert/strict');
const { simpleParser } = require('mailparser');
const { isAutomatic, isOptOut, ownWords, readBounce } = require('../src/outbound/lib/classify.ts');
const { compose } = require('../src/services/digest');

const FOOTER = `If this isn't relevant, reply "no" and I won't write again.`;

test('a "no" is understood, and our own quoted footer is not mistaken for one', () => {
  for (const s of ['No', 'no thanks', 'No, thank you.', 'Not interested.', 'STOP', 'Unsubscribe', 'Hi,\nplease remove me from your list', 'Please stop emailing me.']) assert.ok(isOptOut('Re: Hello', s), s);
  assert.ok(isOptOut('unsubscribe', ''));
  for (const s of ["No problem, let's talk on Monday", 'Not at the moment, but ask me in May', 'Sounds good. Our unsubscribe flow is broken, can you help?',
    `Sure, call me.\n\nOn Tue, 22 Dec 2026 at 09:30, Me <me@x.test> wrote:\n> Hi\n> ${FOOTER}`, `Sure.\n\nOn Tue, 22 Dec 2026 at 09:30, Somebody Long\n<me@x.test> wrote:\nno`,
    `Yes please\n\nBest,\nMe\n\n${FOOTER}`, 'Yes\n\nFrom: Me <me@x.test>\nSent: Tuesday\nno']) assert.ok(!isOptOut('Re: Hello', s), s);
  assert.equal(ownWords('Hi\n> quoted\nthere'), 'Hi\nthere');
});

test('out-of-office answers are recognised', async () => {
  const mail = h => simpleParser(`From: a@x.test\r\n${h}\r\n\r\nAway`);
  assert.ok(isAutomatic(await mail('Subject: Hi\r\nAuto-Submitted: auto-replied')));
  assert.ok(isAutomatic(await mail('Subject: Automatic reply: Hello')));
  assert.ok(isAutomatic(await mail('Subject: Out of Office: Hello')));
  assert.ok(!isAutomatic(await mail('Subject: Re: Hello\r\nAuto-Submitted: no')));
  assert.ok(!isAutomatic(await mail('Subject: Re: Automation work')));
});

const report = (action, status) => ['From: Mail Delivery <mailer-daemon@mx.test>', 'Subject: Delivery', 'MIME-Version: 1.0', 'Content-Type: multipart/report; report-type=delivery-status; boundary=B', '',
  '--B', 'Content-Type: text/plain', '', 'Sorry', '--B', 'Content-Type: message/delivery-status', '', 'Reporting-MTA: dns; mx.test', '', 'Final-Recipient: rfc822; Asha@co0.example', `Action: ${action}`, `Status: ${status}`,
  'Diagnostic-Code: smtp; 550 no such user', '', '--B', 'Content-Type: message/rfc822', '', 'Message-ID: <abc@outreach.test>', 'Subject: Hi', '', 'Body', '--B--', ''].join('\r\n');

test('a final bounce is told apart from a delay', async () => {
  const read = async raw => readBounce(await simpleParser(raw), raw);
  const b = await read(report('failed', '5.1.1'));
  assert.equal(b.failed, true); assert.equal(b.recipient, 'asha@co0.example'); assert.ok(b.messageIds.includes('<abc@outreach.test>')); assert.match(b.response, /5\.1\.1 .*no such user/);
  assert.equal((await read(report('delayed', '4.4.1'))).failed, false);
  assert.equal(await read('From: a@x.test\r\nSubject: Re: hi\r\n\r\nstatus 5.1.1'), null);
});

test('the summary email lists what matters and is skipped when there is nothing', () => {
  const none = { newMatches: [], followUps: [], replies: [], outbound: { inbox: {}, linkedinReady: 4, breaker: null } };
  assert.equal(compose(none), null);
  const m = compose({ ...none, newMatches: [{ match_score: 82, job_title: 'SMTP Engineer', company_name: 'Acme', apply_link: 'https://a.test/1' }],
    followUps: [{ job_title: 'Dev', company_name: 'Beta', follow_up_date: '2026-12-22', apply_link: 'https://b.test' }], replies: [{ full_name: 'Asha\r\nBcc: x', company: 'Co' }] });
  assert.equal(m.subject, 'Jobs today: 1 reply, 1 follow-up due, 1 new match');
  assert.match(m.text, /82% SMTP Engineer, Acme/);
});
