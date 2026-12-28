/**
 * Resume tailoring routes (Phase 11).
 *
 *   POST   /api/resume/tailor              body: { jobId }        → returns TailoredResume (preview only, not saved)
 *   POST   /api/resume/versions            body: { jobId, notes } → tailors + saves a version, returns record
 *   GET    /api/resume/versions            [?jobId=]              → list versions (newest first)
 *   GET    /api/resume/versions/:id                                → single version (full content)
 *   PATCH  /api/resume/versions/:id        body: { notes, label }
 *   DELETE /api/resume/versions/:id
 *   GET    /api/resume/versions/:id/download?format=pdf|docx|html|txt
 *
 * Master resume is NEVER modified by these routes.
 */

const express = require('express');
const db = require('../db');
const logger = require('../utils/logger');
const { matchJob } = require('../utils/matcher');
const { analyzeJob } = require('../services/intelligence');
const { parseResume } = require('../services/resumeParser');
const { getAllCompanies } = require('../config/companies');
const { tailorForJob, renderText, renderHtml } = require('../services/resumeTailor');
const { toPdf, toDocx } = require('../services/resumeExport');

const { toId, idParam } = require('../utils/params');

const router = express.Router();
router.param('id', idParam);

// Build the tailored resume for a given jobId. Does NOT save.
async function buildTailored(jobId) {
  const job = await db.getJobById(jobId);
  if (!job) throw Object.assign(new Error(`job ${jobId} not found`), { status: 404 });

  const masterProfile = await db.getProfile() || {};

  // Optional: enrich master resume via the parser if resume_path is set.
  let parsedResume = null;
  if (masterProfile.resume_path) {
    try { parsedResume = await parseResume(masterProfile.resume_path); }
    catch (e) {
      if (e.code === 'MISSING_DEP') logger.warn({ err: e.message }, 'resumeParser deps missing, skipping enrichment');
      else logger.warn({ err: e.message }, 'resumeParser failed, using DB profile only');
    }
  }

  // Match + intelligence (reuses the same code the dashboard uses).
  const m = matchJob(job);
  const companyMeta = getAllCompanies().find(c => (c.name || '').toLowerCase() === (job.company_name || '').toLowerCase()) || {};
  const intelligence = analyzeJob(job, m, companyMeta);

  const tailored = tailorForJob({ masterProfile, parsedResume, job, intelligence });
  return { job, tailored, intelligence, matchScore: m.score };
}

// POST /api/resume/tailor — preview, no persistence
router.post('/tailor', async (req, res) => {
  try {
    const { jobId } = req.body || {};
    if (!toId(jobId)) return res.status(400).json({ success: false, error: 'jobId must be a job number' });
    const { tailored, matchScore } = await buildTailored(parseInt(jobId));
    res.json({ success: true, tailored, matchScore });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

// POST /api/resume/versions — tailor + save
router.post('/versions', async (req, res) => {
  try {
    const { jobId, notes, label } = req.body || {};
    if (!toId(jobId)) return res.status(400).json({ success: false, error: 'jobId must be a job number' });

    const { tailored, job } = await buildTailored(parseInt(jobId));
    // Pick a version label: user-supplied, else auto-increment "v1/v2/…" per job.
    let finalLabel = label;
    if (!finalLabel) {
      const prior = await db.listResumeVersions({ jobId: parseInt(jobId) });
      finalLabel = `v${prior.length + 1}`;
    }
    const saved = await db.createResumeVersion({
      label: finalLabel,
      job_id: parseInt(jobId),
      target_company: job.company_name || '',
      target_role: job.job_title || '',
      notes: notes || '',
      content: tailored,
      ats_score: tailored.atsCoverage?.score || 0,
      keyword_coverage: tailored.atsCoverage?.score || 0
    });
    res.json({ success: true, version: saved });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

// GET /api/resume/versions
router.get('/versions', async (req, res) => {
  try {
    const jobId = req.query.jobId ? toId(req.query.jobId) : undefined;
    if (jobId === null) return res.status(400).json({ success: false, error: 'jobId must be a job number' });
    const versions = await db.listResumeVersions({ jobId });
    res.json({ success: true, versions });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/resume/versions/:id
router.get('/versions/:id', async (req, res) => {
  try {
    const v = await db.getResumeVersion(parseInt(req.params.id));
    if (!v) return res.status(404).json({ success: false, error: 'not found' });
    res.json({ success: true, version: v });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/resume/versions/:id — update label / notes only.
// Content is intentionally NOT patchable through the API (a change would
// invalidate the tailoring integrity contract); use POST /tailor to regenerate.
router.patch('/versions/:id', async (req, res) => {
  try {
    const patch = {};
    if (req.body?.label !== undefined) patch.label = req.body.label;
    if (req.body?.notes !== undefined) patch.notes = req.body.notes;
    const updated = await db.updateResumeVersion(parseInt(req.params.id), patch);
    if (!updated) return res.status(404).json({ success: false, error: 'not found' });
    res.json({ success: true, version: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/resume/versions/:id
router.delete('/versions/:id', async (req, res) => {
  try {
    await db.deleteResumeVersion(parseInt(req.params.id));
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/resume/versions/:id/download?format=pdf|docx|html|txt
router.get('/versions/:id/download', async (req, res) => {
  try {
    const v = await db.getResumeVersion(parseInt(req.params.id));
    if (!v) return res.status(404).json({ success: false, error: 'not found' });
    const format = (req.query.format || 'html').toLowerCase();
    const filenameBase = `${(v.target_company || 'resume').replace(/[^\w-]+/g, '_')}_${v.label}`;
    if (format === 'txt') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.txt"`);
      return res.send(renderText(v.content));
    }
    if (format === 'html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.html"`);
      return res.send(renderHtml(v.content));
    }
    if (format === 'pdf' || format === 'docx') {
      const file = await (format === 'pdf' ? toPdf : toDocx)(v.content);
      const name = [v.content.header?.name, 'Resume', v.target_company].filter(Boolean).join('_').replace(/[^\w-]+/g, '_');
      res.setHeader('Content-Type', format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.${format}"`);
      return res.send(Buffer.from(file));
    }
    return res.status(400).json({ success: false, error: 'format must be pdf, docx, html or txt' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
