/**
 * Resume parser — PDF / DOCX → structured profile fields.
 *
 *   const { parseResume } = require('./resumeParser');
 *   const parsed = await parseResume('/path/to/resume.pdf');
 *   // → { name, email, phone, yearsOfExperience, skills, titles,
 *   //     locations, summary, rawText, source }
 *
 * The parser NEVER touches the active profile. It returns a candidate profile
 * that the route layer can preview / diff / merge with user consent. If
 * pdf-parse or mammoth aren't installed yet, `parseResume` throws a clear
 * message pointing at `npm install`.
 *
 * Extraction is heuristic (regex + skill dictionary), not ML. Good enough to
 * pre-populate a profile — the user reviews it.
 */

const fs = require('fs');
const path = require('path');
const profile = require('../config/profile');
const { parseSections } = require('./resumeSections');

// ── Optional deps: throw a clean install hint if missing. ────────────────────
function requireOptional(mod, npmName) {
  try { return require(mod); }
  catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') {
      const e = new Error(`Optional dependency missing: run "npm install ${npmName}".`);
      e.code = 'MISSING_DEP';
      throw e;
    }
    throw err;
  }
}

// ── Text extraction per file type ────────────────────────────────────────────
async function extractText(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!fs.existsSync(filePath)) throw new Error(`file not found: ${filePath}`);
  const buf = fs.readFileSync(filePath);

  if (ext === '.pdf') {
    const pdfParse = requireOptional('pdf-parse', 'pdf-parse');
    const { text } = await pdfParse(buf);
    return text;
  }
  if (ext === '.docx') {
    const mammoth = requireOptional('mammoth', 'mammoth');
    const { value } = await mammoth.extractRawText({ buffer: buf });
    return value;
  }
  // .txt / .md — treat as plain text
  if (ext === '.txt' || ext === '.md') return buf.toString('utf8');

  throw new Error(`unsupported resume format: ${ext}. Use .pdf, .docx, .txt, or .md.`);
}

// ── Field extractors ────────────────────────────────────────────────────────
function extractEmail(text) {
  const m = text.match(/[\w.+\-]+@[\w-]+\.[\w.-]+/);
  return m ? m[0] : '';
}

function extractPhone(text) {
  // international-ish: +ccc-nnn-... or (nnn) nnn-nnnn, min 10 digits.
  const m = text.match(/(\+?\d[\d\s().\-]{9,}\d)/);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

function extractName(text) {
  // Heuristic: first non-empty line that looks like "First Last" (2-3 tokens,
  // no digits or @-sign) is the candidate name. Skip lines with role words.
  const roleWords = /(engineer|developer|resume|curriculum|cv|profile|summary)/i;
  for (const raw of text.split(/\r?\n/).slice(0, 12)) {
    const line = raw.trim();
    if (!line || line.length > 60) continue;
    if (roleWords.test(line)) continue;
    if (/[@\d]/.test(line)) continue;
    const tokens = line.split(/\s+/).filter(Boolean);
    if (tokens.length < 2 || tokens.length > 4) continue;
    if (tokens.every(t => /^[A-Z][a-zA-Z'.\-]{1,}$/.test(t))) return line;
  }
  return '';
}

function extractYearsOfExperience(text) {
  // Look for "X years of experience", "X+ years", "X yrs" — take the max.
  const hits = [...text.matchAll(/(\d+)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)?/gi)];
  if (hits.length === 0) return null;
  return Math.max(...hits.map(m => parseInt(m[1], 10))) || null;
}

// Skills dictionary — every skill name any active profile can score.
function collectKnownSkillNames() {
  const s = new Set();
  for (const bucket of profile.active.flatMap(p => Object.values(p.skills || {}))) {
    for (const skill of (bucket || [])) s.add(skill.name);
  }
  // Common adjacencies not always in the skill list.
  ['Docker', 'Git', 'JSON', 'YAML', 'Kubernetes', 'GraphQL'].forEach(x => s.add(x));
  return [...s];
}

function extractSkills(text) {
  const known = collectKnownSkillNames();
  const found = new Set();
  const lower = ` ${text.toLowerCase()} `;
  for (const name of known) {
    // Simple case-insensitive word-boundary check. Skills like "REST APIs"
    // become "rest apis" (allowing 's' plural).
    const pat = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').toLowerCase()}s?\\b`);
    if (pat.test(lower)) found.add(name);
  }
  return [...found];
}

function extractJobTitles(text) {
  const targets = (profile.targetTitles || []).map(t => t.toLowerCase());
  const lower = text.toLowerCase();
  return targets.filter(t => lower.includes(t));
}

function extractLocations(text) {
  // Match against preferredLocations first — high signal, no false positives.
  const preferred = (profile.preferredLocations || []).map(l => l.toLowerCase());
  const lower = text.toLowerCase();
  const found = preferred.filter(l => new RegExp(`\\b${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower));
  return [...new Set(found)];
}

function extractSummary(text) {
  // First paragraph after "Summary" / "Profile" / "Objective" heading.
  const m = text.match(/\b(?:summary|profile|objective)\b[\s:.-]*([\s\S]{40,500}?)\n\s*\n/i);
  return m ? m[1].trim().replace(/\s+/g, ' ') : '';
}

/**
 * Parse a resume file into a candidate profile.
 * Never touches the active profile — that merge happens explicitly in the
 * route handler.
 */
async function parseResume(filePath) {
  const rawText = await extractText(filePath);
  return {
    source:            path.basename(filePath),
    name:              extractName(rawText),
    email:             extractEmail(rawText),
    phone:             extractPhone(rawText),
    yearsOfExperience: extractYearsOfExperience(rawText),
    skills:            extractSkills(rawText),
    titles:            extractJobTitles(rawText),
    locations:         extractLocations(rawText),
    summary:           extractSummary(rawText),
    sections:          parseSections(rawText),
    rawText:           rawText.slice(0, 20_000)  // cap for API payloads
  };
}

/**
 * Compute a diff between a parsed resume and the currently-stored DB profile.
 * The route uses this to render a "preview" before the user accepts.
 * Nothing is written by this function.
 */
function diffAgainstDbProfile(parsed, dbProfile = {}) {
  const diff = {};
  const set = (key, current, incoming) => {
    if (!incoming) return;
    if (Array.isArray(incoming)) {
      if (!incoming.length) return;
      const currArr = Array.isArray(current) ? current : [];
      const added = incoming.filter(v => !currArr.includes(v));
      if (added.length) diff[key] = { current: currArr, incoming, added };
    } else if (String(current || '').trim() !== String(incoming).trim()) {
      diff[key] = { current: current || '', incoming };
    }
  };
  set('full_name', dbProfile.full_name, parsed.name);
  set('email',     dbProfile.email,     parsed.email);
  set('phone',     dbProfile.phone,     parsed.phone);
  set('summary',   dbProfile.summary,   parsed.summary);
  set('skills',    dbProfile.skills,    parsed.skills);
  return diff;
}

module.exports = { parseResume, diffAgainstDbProfile };
