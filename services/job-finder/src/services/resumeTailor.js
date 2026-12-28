/**
 * Resume Tailoring Engine (Phase 11).
 *
 *   tailorForJob({ masterProfile, parsedResume, job, intelligence })
 *     → TailoredResume
 *
 * Given a master resume (parsed + DB profile) and a target job, this returns
 * a *structured* tailored resume that:
 *   • REORDERS existing skills (matched-first, missing hidden below the fold)
 *   • REORDERS existing experience bullets by keyword relevance
 *   • Highlights matching projects
 *   • Computes ATS keyword coverage
 *   • Recommends changes to the master (never applies them)
 *
 * Rules — HARD RULES, honoured by every function below:
 *   1. NEVER invent skills, projects, companies, certifications, or dates.
 *   2. Only fields present in the master resume can appear in the tailored one.
 *   3. Every reorder / emphasis is derived from the target job's *matched
 *      keywords* — no interpretation is required.
 *   4. The master resume is a read-only input. This module never writes to it.
 *
 * Output shape (all fields are optional — missing input → missing output):
 *   {
 *     header:  { name, email, phone, location, links }        // from master
 *     summary: string                                          // from master
 *     skills:  { emphasised: [], other: [], missingFromJob: [] }
 *     experience: [                                            // reordered
 *       { company, role, dates, bullets: [ { text, matched: [], score } ] }
 *     ],
 *     projects: [                                              // reordered
 *       { name, description, bullets: [], matched: [], score }
 *     ],
 *     education: [...]                                         // pass-through
 *     atsCoverage:   { covered: [], missing: [], score }
 *     suggestions:   string[]                                  // never auto-applied
 *     target:        { job_id, company, role }                 // context tag
 *     integrity: {
 *       source: 'master-resume',
 *       invented: false,
 *       generatedAt: ISO
 *     }
 *   }
 */

// ── Helpers ─────────────────────────────────────────────────────────────────
function toLower(x) { return String(x || '').toLowerCase(); }

// Count how many of `keywords` appear (case-insensitive, word-boundary) in text.
function keywordHits(text, keywords) {
  const lower = ` ${toLower(text)} `;
  const hits = [];
  for (const kw of keywords) {
    const w = toLower(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${w}\\b`).test(lower)) hits.push(kw);
  }
  return hits;
}

// Rank bullets by matched-keyword count (desc), preserving stable order for ties.
function rankBullets(bullets, keywords) {
  return bullets
    .map((b, i) => {
      const text = typeof b === 'string' ? b : (b.text || b.description || '');
      const matched = keywordHits(text, keywords);
      return { text, matched, score: matched.length, originalIndex: i };
    })
    .sort((a, b) => (b.score - a.score) || (a.originalIndex - b.originalIndex));
}

// "Deliverability" on the resume covers "Email Deliverability" in the match report.
function sameSkill(a, b) {
  const x = ` ${toLower(a).replace(/[^a-z0-9+#.]+/g, ' ').trim()} `, y = ` ${toLower(b).replace(/[^a-z0-9+#.]+/g, ' ').trim()} `;
  return x.trim() !== '' && y.trim() !== '' && (x.includes(y) || y.includes(x));
}

function uniq(arr) { return [...new Set(arr)]; }

// Extract keyword set that the tailored resume should try to cover.
function buildTargetKeywords({ job, intelligence }) {
  const set = new Set();
  const push = (arr) => { for (const s of (arr || [])) if (s) set.add(String(s)); };
  push(intelligence?.matchedSkills);
  push(intelligence?.missingSkills);
  push(intelligence?.requiredTechnologies);
  // Also seed from the job description itself for anything not in the profile
  // dictionary — but only single-word / short tokens to avoid noise.
  const desc = String(job?.description || '');
  for (const m of desc.matchAll(/\b([A-Z][A-Za-z0-9\.\-]{2,20})\b/g)) set.add(m[1]);
  return [...set];
}

// ── Core ────────────────────────────────────────────────────────────────────

/**
 * @param {object} args
 * @param {object} args.masterProfile   DB user_profile row (name/email/phone/skills/experience/education/…)
 * @param {object} [args.parsedResume]  Output of resumeParser.parseResume (skills/titles/etc.)
 * @param {object} args.job             DB jobs row (with intelligence attached optionally)
 * @param {object} [args.intelligence]  intelligence report (if not present, pass in match result skills)
 * @returns {object} TailoredResume
 */
function tailorForJob({ masterProfile = {}, parsedResume = null, job = {}, intelligence = null } = {}) {
  const now = new Date().toISOString();
  const targetKeywords = buildTargetKeywords({ job, intelligence });
  // The resume file is what the user really sends, so its wording wins over the
  // short saved profile, unless the user typed their own bullets there.
  const typedBullets = (masterProfile.experience || []).some?.(e => e.bullets?.length);
  const resume = typedBullets ? null : parsedResume?.sections || null;

  // ── Header (pass-through) ────────────────────────────────────────────────
  const written = re => (parsedResume?.rawText || '').match(re)?.[0] || '';
  const header = {
    name:     masterProfile.full_name || parsedResume?.name  || '',
    email:    masterProfile.email     || parsedResume?.email || '',
    phone:    masterProfile.phone     || parsedResume?.phone || '',
    location: masterProfile.location  || '',
    links: [
      masterProfile.linkedin_url  || written(/linkedin\.com\/in\/[\w-]+/i),
      masterProfile.github_url    || written(/github\.com\/[\w-]+/i),
      masterProfile.portfolio_url || ''
    ].filter(Boolean)
  };
  const summary = resume?.summary || masterProfile.summary || parsedResume?.summary || '';

  // ── Skills — reorder, don't invent ───────────────────────────────────────
  const masterSkills = resume?.skills.length ? resume.skills.flatMap(g => g.items)
                     : Array.isArray(masterProfile.skills) ? masterProfile.skills
                     : Array.isArray(parsedResume?.skills) ? parsedResume.skills
                     : [];
  // missingSkills also lists profile skills the ad never names, so check the ad.
  const ad = `${job.job_title || ''} ${job.description || ''}`;
  const mentions = (text, w) => keywordHits(text, [w, w.replace(/s$/i, ''), `${w}s`]).length > 0;
  const wanted = [...(intelligence?.matchedSkills || []), ...(intelligence?.missingSkills || []).filter(w => mentions(ad, w))];
  const isWanted = s => wanted.some(w => sameSkill(s, w));

  const emphasised = masterSkills.filter(isWanted);
  const other      = masterSkills.filter(s => !isWanted(s));
  const groups = (resume?.skills || []).map(g => ({ label: g.label, items: [...g.items.filter(isWanted), ...g.items.filter(s => !isWanted(s))] }));
  // Skills the job wants but the master does NOT have — surfaced separately
  // as a gap report. NEVER added to `emphasised` (that would be inventing).
  const everything = resume ? JSON.stringify(resume) : '';
  const missingFromJob = wanted.filter(w => !masterSkills.some(s => sameSkill(s, w)) && !mentions(everything, w));

  // ── Experience bullets — reorder by relevance ─────────────────────────────
  const rawExp = resume ? resume.experience : Array.isArray(masterProfile.experience) ? masterProfile.experience : [];
  const experience = rawExp.map(e => {
    const bullets = Array.isArray(e.bullets) ? e.bullets
                  : Array.isArray(e.responsibilities) ? e.responsibilities
                  : Array.isArray(e.achievements) ? e.achievements
                  : [];
    const ranked = rankBullets(bullets, targetKeywords);
    const roleText = `${e.role || e.title || ''} ${bullets.join(' ')}`;
    const roleMatched = uniq(keywordHits(roleText, targetKeywords));
    return {
      company: e.company || '',
      role:    e.role || e.title || '',
      dates:   e.dates || e.duration || `${e.start_date || ''}${e.end_date ? ' — ' + e.end_date : ''}`,
      bullets: ranked,
      score:   roleMatched.length
    };
  }); // newest first, as written: employers read a job history in date order

  // ── Projects — reorder + score ───────────────────────────────────────────
  const rawProjects = resume ? resume.projects : Array.isArray(masterProfile.projects) ? masterProfile.projects : [];
  const projects = rawProjects.map(p => {
    const bullets = Array.isArray(p.bullets) ? p.bullets : [];
    const rank = rankBullets(bullets, targetKeywords);
    const blob = `${p.name || ''} ${p.description || ''} ${bullets.join(' ')}`;
    const matched = uniq(keywordHits(blob, targetKeywords));
    return {
      name:        p.name || '',
      description: p.description || '',
      bullets:     rank,
      matched,
      score:       matched.length
    };
  }).sort((a, b) => b.score - a.score);

  // ── ATS keyword coverage ─────────────────────────────────────────────────
  const resumeBlob = [
    header.name, summary,
    masterSkills.join(' '),
    rawExp.map(e => `${e.role || ''} ${e.company || ''} ${(e.bullets || []).join(' ')}`).join(' '),
    rawProjects.map(p => `${p.name || ''} ${p.description || ''} ${(p.bullets || []).join(' ')}`).join(' ')
  ].join(' ');
  const covered = uniq(keywordHits(resumeBlob, targetKeywords));
  const missing = targetKeywords.filter(k => !covered.map(toLower).includes(toLower(k)));
  const atsScore = targetKeywords.length ? Math.round((covered.length / targetKeywords.length) * 100) : 0;

  // ── Suggestions (never auto-applied) ─────────────────────────────────────
  const suggestions = [];
  for (const gap of missingFromJob.slice(0, 5)) {
    suggestions.push(`Consider learning: ${gap}`);
  }
  for (const s of emphasised.slice(0, 4)) {
    suggestions.push(`Move "${s}" higher in the Skills section — the JD emphasises it.`);
  }
  if (projects.length && projects[0].matched.length >= 3) {
    suggestions.push(`Lead with the "${projects[0].name}" project — it covers ${projects[0].matched.slice(0,3).join(', ')}.`);
  }

  return {
    header,
    summary,
    skills:      { emphasised, other, missingFromJob, groups },
    experience,
    projects,
    education:   Array.isArray(masterProfile.education) ? masterProfile.education : [],
    educationLines: resume?.education || [],
    extra:       resume?.extra || [],
    atsCoverage: { covered, missing, score: atsScore },
    suggestions,
    target: {
      job_id: job.id || null,
      company: job.company_name || '',
      role: job.job_title || ''
    },
    integrity: { source: 'master-resume', invented: false, generatedAt: now }
  };
}

// ── Renderers ───────────────────────────────────────────────────────────────

function renderText(tr) {
  const out = [];
  if (tr.header.name)  out.push(tr.header.name);
  out.push([tr.header.email, tr.header.phone, tr.header.location].filter(Boolean).join(' | '));
  if (tr.header.links?.length) out.push(tr.header.links.join(' | '));
  if (tr.summary) { out.push('', 'SUMMARY', tr.summary); }
  if (tr.skills.emphasised.length || tr.skills.other.length) {
    out.push('', 'SKILLS');
    if (tr.skills.emphasised.length) out.push('  Emphasised: ' + tr.skills.emphasised.join(', '));
    if (tr.skills.other.length)      out.push('  Other:      ' + tr.skills.other.join(', '));
  }
  if (tr.experience.length) {
    out.push('', 'EXPERIENCE');
    for (const e of tr.experience) {
      out.push(`  ${e.role} — ${e.company}  (${e.dates || ''})`);
      for (const b of e.bullets) out.push(`    • ${b.text}`);
    }
  }
  if (tr.projects.length) {
    out.push('', 'PROJECTS');
    for (const p of tr.projects) {
      out.push(`  ${p.name}${p.description ? ' — ' + p.description : ''}`);
      for (const b of p.bullets) out.push(`    • ${b.text}`);
    }
  }
  if (tr.education.length) {
    out.push('', 'EDUCATION');
    for (const ed of tr.education) {
      out.push(`  ${ed.degree || ''} — ${ed.school || ed.institution || ''} (${ed.year || ed.dates || ''})`);
    }
  }
  out.push('', `[ATS coverage: ${tr.atsCoverage.score}% — ${tr.atsCoverage.covered.length}/${tr.atsCoverage.covered.length + tr.atsCoverage.missing.length}]`);
  return out.join('\n');
}

function renderHtml(tr) {
  const esc = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const chip = (s, matched) => `<span class="chip${matched ? ' chip-match' : ''}">${esc(s)}</span>`;
  const bulletHtml = (b) => `<li${b.matched?.length ? ' class="matched"' : ''}>${esc(b.text)}</li>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(tr.header.name || 'Resume')}</title>
    <style>
      body { font: 14px -apple-system, Segoe UI, Roboto, sans-serif; max-width: 780px; margin: 32px auto; color: #222; }
      h1 { margin-bottom: 4px; }
      h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #666; margin: 22px 0 6px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
      .header-sub { color: #555; margin-bottom: 12px; }
      .chip { display:inline-block; padding: 2px 8px; margin: 2px; background: #eef2f6; border-radius: 10px; font-size: 12px; }
      .chip-match { background: #cfe2ff; color: #084298; }
      ul { margin: 4px 0 8px 20px; padding: 0; }
      li { margin-bottom: 3px; }
      li.matched { font-weight: 600; }
      .role-line { font-weight: 600; margin-top: 8px; }
      .ats { margin-top: 20px; padding: 10px; background: #f8f9fb; border-radius: 6px; font-size: 12px; color: #555; }
    </style></head><body>
    <h1>${esc(tr.header.name || '')}</h1>
    <div class="header-sub">${esc([tr.header.email, tr.header.phone, tr.header.location].filter(Boolean).join(' | '))}</div>
    ${tr.header.links.length ? `<div class="header-sub">${tr.header.links.map(esc).join(' | ')}</div>` : ''}
    ${tr.summary ? `<h2>Summary</h2><p>${esc(tr.summary)}</p>` : ''}
    <h2>Skills</h2>
    <div>${[...tr.skills.emphasised.map(s => chip(s, true)), ...tr.skills.other.map(s => chip(s, false))].join('')}</div>
    ${tr.experience.length ? `<h2>Experience</h2>${tr.experience.map(e => `
      <div class="role-line">${esc(e.role)} — ${esc(e.company)} <span style="color:#777">${esc(e.dates || '')}</span></div>
      <ul>${e.bullets.map(bulletHtml).join('')}</ul>
    `).join('')}` : ''}
    ${tr.projects.length ? `<h2>Projects</h2>${tr.projects.map(p => `
      <div class="role-line">${esc(p.name)}${p.description ? ' — ' + esc(p.description) : ''}</div>
      <ul>${p.bullets.map(bulletHtml).join('')}</ul>
    `).join('')}` : ''}
    ${tr.education.length ? `<h2>Education</h2><ul>${tr.education.map(ed => `<li>${esc(ed.degree || '')} — ${esc(ed.school || ed.institution || '')} (${esc(ed.year || ed.dates || '')})</li>`).join('')}</ul>` : ''}
    <div class="ats">ATS keyword coverage: <b>${tr.atsCoverage.score}%</b> — matched ${tr.atsCoverage.covered.length}/${tr.atsCoverage.covered.length + tr.atsCoverage.missing.length}. Missing: ${tr.atsCoverage.missing.slice(0, 10).map(esc).join(', ') || 'none'}.</div>
    </body></html>`;
}

module.exports = { tailorForJob, renderText, renderHtml };
