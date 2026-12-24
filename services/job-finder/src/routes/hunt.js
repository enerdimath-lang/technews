const express = require('express');
const router = express.Router();
const db = require('../db');
const { exportHuntExcel } = require('../utils/excelExport');
const logger = require('../utils/logger');

// GET /api/hunt/companies — custom + active rows for the hunt table.
router.get('/companies', async (_req, res) => {
  try {
    const companies = await db.getCustomActiveCompanies();
    res.json({ success: true, count: companies.length, companies });
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/hunt/companies failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/hunt — append a manual_jobs row. job_url defaults to the
// company's career_url so the Excel export always has a click-through.
router.post('/', async (req, res) => {
  try {
    const { company_id, job_title, job_id, notes } = req.body || {};
    const cid = parseInt(company_id, 10);
    if (!Number.isFinite(cid)) {
      return res.status(400).json({ success: false, error: 'company_id is required' });
    }
    if (!job_title && !job_id && !notes) {
      return res.status(400).json({ success: false, error: 'at least one of job_title / job_id / notes is required' });
    }
    // Pull career_url so we can persist it onto the manual_jobs row even if
    // the underlying tracked_companies row is later edited or deleted.
    const company = (await db.getTrackedCompanies()).find(c => c.id === cid);
    if (!company) return res.status(404).json({ success: false, error: 'company not found' });

    const row = await db.insertManualJob({
      company_id: cid,
      job_title: job_title?.trim() || null,
      job_id: job_id?.trim() || null,
      job_url: company.career_url,
      notes: notes?.trim() || null
    });
    res.json({ success: true, manual_job: row });
  } catch (err) {
    logger.error({ err: err.message }, 'POST /api/hunt failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/hunt/excel — download all saved manual jobs as XLSX.
router.get('/excel', async (_req, res) => {
  try {
    const rows = await db.getManualJobs();
    const buffer = await exportHuntExcel(rows);
    const date = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="hunt_${date}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    logger.error({ err: err.message }, 'GET /api/hunt/excel failed');
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
