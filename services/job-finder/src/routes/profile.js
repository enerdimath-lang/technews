const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { randomUUID } = require('crypto');
const db = require('../db');
const { parseResume, diffAgainstDbProfile } = require('../services/resumeParser');

const router = express.Router();

const RESUME_DIR = path.join(__dirname, '../../data/resume');
if (!fs.existsSync(RESUME_DIR)) fs.mkdirSync(RESUME_DIR, { recursive: true });

const uploader = storage => multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.doc', '.docx'];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  },
  limits: { fileSize: 5 * 1024 * 1024 }
});
const upload = uploader(multer.diskStorage({
  destination: (req, file, cb) => cb(null, RESUME_DIR),
  filename: (req, file, cb) => cb(null, `resume${path.extname(file.originalname).toLowerCase()}`)
}));
// Parsing is a preview: keep it away from the saved resume and delete it after.
const previewUpload = uploader(multer.diskStorage({
  destination: os.tmpdir(),
  filename: (req, file, cb) => cb(null, `resume-preview-${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
}));

router.get('/', async (_req, res) => {
  try {
    const profile = await db.getProfile();
    res.json({ success: true, profile });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/', async (req, res) => {
  try {
    await db.updateProfile(req.body);
    const profile = await db.getProfile();
    res.json({ success: true, profile });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/resume', upload.single('resume'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded or invalid format. Accepted: PDF, DOC, DOCX' });
    await db.updateProfile({ resume_path: req.file.path });
    res.json({ success: true, message: 'Resume uploaded successfully', path: req.file.path });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/profile/parse-resume
 *
 * Parses either an uploaded resume (multipart "resume") or, if none supplied,
 * the resume already on disk (user_profile.resume_path). Returns:
 *   { parsed, diff }
 * where `parsed` is the extracted fields and `diff` shows what would change
 * if the user accepts. **This route never mutates the profile.** The client
 * calls PUT /api/profile with the fields it wants applied.
 *
 * Query flag ?apply=true will additive-merge non-empty scalars + append new
 * skills to the DB profile after parsing. Existing non-empty fields are
 * preserved (never overwritten) so a bad parse can't clobber good data.
 */
router.post('/parse-resume', previewUpload.single('resume'), async (req, res) => {
  try {
    let filePath = req.file?.path;
    if (!filePath) {
      const p = await db.getProfile();
      filePath = p?.resume_path || '';
    }
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(400).json({
        success: false,
        error: 'No resume to parse. Upload one via /api/profile/resume or attach it to this request.'
      });
    }

    const parsed = await parseResume(filePath);
    const dbProfile = await db.getProfile() || {};
    const diff = diffAgainstDbProfile(parsed, dbProfile);

    if (req.query.apply === 'true') {
      // Additive merge: only fill blanks, only add new skills.
      const patch = {};
      if (!dbProfile.full_name && parsed.name)  patch.full_name = parsed.name;
      if (!dbProfile.email     && parsed.email) patch.email     = parsed.email;
      if (!dbProfile.phone     && parsed.phone) patch.phone     = parsed.phone;
      if (!dbProfile.summary   && parsed.summary) patch.summary = parsed.summary;
      if (parsed.skills?.length) {
        const existing = Array.isArray(dbProfile.skills) ? dbProfile.skills : [];
        const merged = [...new Set([...existing, ...parsed.skills])];
        if (merged.length > existing.length) patch.skills = merged;
      }
      if (Object.keys(patch).length) await db.updateProfile(patch);
      return res.json({ success: true, parsed, diff, applied: patch });
    }

    res.json({ success: true, parsed, diff, applied: null });
  } catch (err) {
    if (err.code === 'MISSING_DEP') {
      return res.status(501).json({ success: false, error: err.message });
    }
    res.status(/^unsupported resume format/.test(err.message) ? 400 : 500).json({ success: false, error: err.message });
  } finally {
    if (req.file) fs.rm(req.file.path, { force: true }, () => {});
  }
});

module.exports = router;
