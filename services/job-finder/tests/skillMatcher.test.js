const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeSkillText, normalizeSkillList } = require('../src/utils/skillMatcher');

test('normalizes common skill aliases to a canonical form', () => {
  assert.equal(normalizeSkillText('SMTP'), 'smtp');
  assert.equal(normalizeSkillText('smtp'), 'smtp');
  assert.equal(normalizeSkillText('Simple Mail Transfer Protocol'), 'smtp');
  assert.equal(normalizeSkillText('AWS SES'), 'aws ses');
  assert.equal(normalizeSkillText('Amazon SES'), 'aws ses');
  assert.equal(normalizeSkillText('KumoMTA'), 'kumomta');
  assert.equal(normalizeSkillText('Kumo MTA'), 'kumomta');
  assert.equal(normalizeSkillText('NodeJS'), 'node.js');
  assert.equal(normalizeSkillText('Postgres'), 'postgresql');
  assert.equal(normalizeSkillText('DomainKeys Identified Mail'), 'dkim');
  assert.equal(normalizeSkillText('Sender Policy Framework'), 'spf');
  assert.equal(normalizeSkillText('Domain-based Message Authentication'), 'dmarc');
});

test('dedupes normalized skills while preserving the canonical display name', () => {
  const result = normalizeSkillList(['SMTP', 'smtp', 'Simple Mail Transfer Protocol', 'AWS SES', 'Amazon SES']);
  assert.deepEqual(result, ['SMTP', 'AWS SES']);
});
