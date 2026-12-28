const express = require('express');
const insights = require('../services/insights');
const digest = require('../services/digest');
const backup = require('../services/backup');
const sourceHealth = require('../services/sourceHealth');
const { jobServices } = require('./jobs');
const logger = require('../utils/logger');

const router = express.Router();
const h = fn => (req, res) => fn(req).then(out => res.json({ success: true, ...out }), err => {
  logger.error({ err: err.message }, 'insights request failed');
  res.status(500).json({ success: false, error: err.message });
});

router.get('/today', h(async () => ({ ...await insights.todaySummary(), email: await digest.status() })));
router.get('/weekly', h(req => insights.weekly(req.query.weeks)));
router.get('/sources', h(async () => ({ sources: await sourceHealth.report(jobServices.map(s => s.name)) })));
router.get('/backups', h(async () => backup.status()));
router.post('/backups', h(async () => ({ backup: await backup.create() })));

module.exports = router;
