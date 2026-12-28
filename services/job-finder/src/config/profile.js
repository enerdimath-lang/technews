/**
 * Active matching profiles.
 *
 * Each file in ./profiles/ describes one kind of role and how to score it. Every
 * job is scored by every active profile and keeps its best score. The title
 * gate for each profile is in ./roleFamilies.js.
 *
 * This module exports the main profile (the first active one), with the full
 * list as `profile.active`. ACTIVE_PROFILE narrows the list, for example
 * ACTIVE_PROFILE=email-infrastructure.
 */

const AVAILABLE = {
  'email-infrastructure': require('./profiles/email-infrastructure'),
  'backend-automation':   require('./profiles/backend-automation'),
  'fde-ai':               require('./profiles/fde-ai')
};

const ids = (process.env.ACTIVE_PROFILE || Object.keys(AVAILABLE).join(','))
  .toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const unknown = ids.find(id => !AVAILABLE[id]);
if (unknown || !ids.length) {
  throw new Error(`Unknown ACTIVE_PROFILE "${unknown || ''}". Available: ${Object.keys(AVAILABLE).join(', ')}`);
}

const active = [...new Set(ids)].map(id => AVAILABLE[id]);

module.exports = {
  ...active[0],
  active,
  /** The active profile with this id, or null. */
  byId: id => active.find(p => p.id === id) || null
};
