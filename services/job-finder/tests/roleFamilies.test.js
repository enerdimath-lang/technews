const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// A throwaway file, so an interrupted run can never damage the real roles.
const OVERLAY = path.join(require('os').tmpdir(), `roles-overlay-${process.pid}.json`);
process.env.ROLES_OVERLAY_PATH = OVERLAY;

const HAD_OVERLAY = fs.existsSync(OVERLAY);
const ORIGINAL = HAD_OVERLAY ? fs.readFileSync(OVERLAY, 'utf8') : null;

function writeOverlay(obj) {
  fs.writeFileSync(OVERLAY, JSON.stringify(obj, null, 2) + '\n');
}
function restore() {
  if (HAD_OVERLAY) fs.writeFileSync(OVERLAY, ORIGINAL);
  else if (fs.existsSync(OVERLAY)) fs.unlinkSync(OVERLAY);
}

// roleFamilies caches nothing itself, but roleStore mtime-caches the overlay —
// clearing the require cache between cases keeps each assertion independent.
function fresh() {
  delete require.cache[require.resolve('../src/config/roleFamilies')];
  delete require.cache[require.resolve('../src/config/roleStore')];
  return require('../src/config/roleFamilies');
}

test('with no overlay, the built-in 18 families are unchanged', () => {
  restore();
  if (fs.existsSync(OVERLAY)) fs.unlinkSync(OVERLAY);
  const rf = fresh();
  assert.equal(rf.activeFamilies().length, 18);
  assert.equal(rf.isTargetRole('Email Deliverability Engineer', 'Email Deliverability Engineer'), true);
  assert.equal(rf.isTargetRole('Graphic Designer', 'Graphic Designer'), false);
});

test('a custom role widens the allow-list without matching loose keywords', () => {
  writeOverlay({
    roles: [{ id: 'email-warmup-engineer', label: 'Email Warmup Engineer', priority: 'High', enabled: true }],
    disabled: []
  });
  const rf = fresh();
  assert.equal(rf.activeFamilies().length, 19);
  assert.equal(rf.isTargetRole('Email Warmup Engineer', 'Email Warmup Engineer'), true);
  assert.equal(rf.isTargetRole('Senior Email Warmup Engineer', ''), true);
  // The whole phrase is required — a single shared keyword must NOT match.
  assert.equal(rf.isTargetRole('Email Marketing Coordinator', 'we do warmup'), false);
  assert.equal(rf.isTargetRole('Warmup Specialist', ''), false);
  restore();
});

test('a disabled built-in family drops out of the allow-list', () => {
  writeOverlay({ roles: [], disabled: ['crm-engineer'] });
  const rf = fresh();
  assert.equal(rf.activeFamilies().length, 17);
  assert.equal(rf.isTargetRole('CRM Engineer', 'CRM Engineer'), false);
  assert.equal(rf.isTargetRole('SMTP Engineer', 'SMTP Engineer'), true);
  restore();
});

test('a custom role can require description context, like the built-in backend families', () => {
  writeOverlay({
    roles: [{ id: 'platform-engineer-mail', label: 'Platform Engineer', priority: 'Medium', context: 'email', enabled: true }],
    disabled: []
  });
  const rf = fresh();
  assert.equal(rf.isTargetRole('Platform Engineer', 'Platform Engineer building dashboards'), false);
  assert.equal(rf.isTargetRole('Platform Engineer', 'Platform Engineer owning our SMTP and DKIM stack'), true);
  restore();
});

test('priority maps to the role weight the matcher scales by', () => {
  writeOverlay({
    roles: [
      { id: 'aaa-role', label: 'Aaa Role', priority: 'High', enabled: true },
      { id: 'bbb-role', label: 'Bbb Role', priority: 'Low', enabled: true }
    ],
    disabled: []
  });
  const rf = fresh();
  const byId = Object.fromEntries(rf.activeFamilies().map(f => [f.id, f]));
  assert.equal(byId['aaa-role'].weight, 1.0);
  assert.equal(byId['bbb-role'].weight, 0.7);
  restore();
});

test.after(() => restore());
