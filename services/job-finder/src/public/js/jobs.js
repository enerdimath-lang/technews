let allSources = [];
let currentPage = 1;
const PAGE_SIZE = 50;

// Auto-fill is enabled only for jobs in this category set. Server-side
// eligibility (profile.autoApplyCategories) is authoritative — this mirror is
// UI hinting only, so surface any category not in the set with a * button.
const EMAIL_INFRA_CATEGORIES = new Set([
  'Email Infrastructure',
  'Deliverability Tools',
  'Email Service Provider',
  'Marketing Automation',
  'Cold Email',
  'Cloud Messaging',
  'Customer Engagement',
  'Email Validation'
]);
const AUTO_APPLY_MIN_SCORE = 80;

// Client-side mirror of src/config/badges.js — the server already stamps
// match_badge on every job, so this only covers rows that predate the field.
function badgeFor(score) {
  const s = Number(score) || 0;
  if (s >= 90) return { id: 'apply-now',     label: 'Apply Now' };
  if (s >= 80) return { id: 'high-priority', label: 'High Priority' };
  if (s >= 70) return { id: 'good-match',    label: 'Good Match' };
  return { id: 'below-threshold', label: 'Below Threshold' };
}

async function init() {
  try {
    const sourcesData = await API.getSources();
    allSources = sourcesData.sources || [];
    const sel = document.getElementById('sourceFilter');
    allSources.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s; opt.textContent = s;
      sel.appendChild(opt);
    });
  } catch (e) { console.error(e); }

  await loadJobs();

  const searchEl = document.getElementById('searchInput');
  if (searchEl) searchEl.addEventListener('keypress', e => {
    if (e.key === 'Enter') loadJobs(1);
  });
}

/** The filter bar as query parameters, shared by the list and the export. */
function readFilters() {
  const params = {};
  const get = (id) => document.getElementById(id);
  const val = (id) => get(id) ? get(id).value : '';
  const search   = val('searchInput').trim();
  const source   = val('sourceFilter');
  const profile  = val('profileFilter');
  const status   = val('statusFilter');
  const hours    = val('hoursFilter');
  const region   = val('regionFilter');
  const minScore = val('minScoreFilter');
  const ats      = val('atsFilter');
  const category = val('categoryFilter');
  const remote   = val('remoteFilter');
  const sort     = val('sortFilter');
  const recommendation = val('recommendationFilter');
  const readiness      = val('readinessFilter');
  const verifiedOnly = get('verifiedOnlyFilter')?.checked ? 'true' : '';
  const allRoles     = get('allRolesFilter')?.checked ? 'true' : '';

  if (search)      params.search   = search;
  if (source)      params.source   = source;
  if (profile)     params.profile  = profile;
  if (status)      params.status   = status;
  if (hours)       params.hours    = hours;
  if (region)      params.region   = region;
  if (minScore != null && minScore !== '') params.minScore = minScore;
  if (ats)         params.ats      = ats;
  if (category)    params.category = category;
  if (remote)      params.remote   = remote;
  if (sort)        params.sort     = sort;
  if (recommendation) params.recommendation = recommendation;
  if (readiness)      params.readiness      = readiness;
  if (verifiedOnly) params.verifiedOnly = verifiedOnly;
  if (allRoles)     params.allRoles    = allRoles;
  return params;
}

function exportExcel() {
  location.href = `/api/jobs/excel?${new URLSearchParams(readFilters())}`;
}

async function loadJobs(page = 1) {
  currentPage = page;
  const content = document.getElementById('jobsContent');
  content.innerHTML = '<div class="loading"><div class="spinner"></div><p>Loading jobs...</p></div>';

  try {
    const data = await API.getJobs({ ...readFilters(), page, limit: PAGE_SIZE });

    document.getElementById('stats').innerHTML = `
      <div class="stat-card"><div class="number">${data.total || 0}</div><div class="label">Total Matched</div></div>
      <div class="stat-card"><div class="number">${data.count || 0}</div><div class="label">Showing</div></div>
      <div class="stat-card"><div class="number">${allSources.length}</div><div class="label">Sources</div></div>
    `;

    if (!data.jobs || data.jobs.length === 0) {
      content.innerHTML = '<div class="alert alert-info">No jobs found. Try lowering the Match filter or fetch new jobs.</div>';
      return;
    }

    let html = '<div class="table-wrapper"><table><thead><tr>';
    html += [
      '<th style="width:1%"></th>',
      '<th>Match</th>',
      '<th>Badge</th>',
      '<th>Role Family</th>',
      '<th>Role</th>',
      '<th>Company</th>',
      '<th>Experience</th>',
      '<th>Core Skills</th>',
      '<th>Missing Skills</th>',
      '<th>Location</th>',
      '<th>Posted</th>',
      '<th>Apply</th>',
      '<th>Auto Fill</th>'
    ].join('');
    html += '</tr></thead><tbody>';

    for (const job of data.jobs) {
      const applyStatus = job.apply_status || 'unapplied';
      const date = job.posted_date ? new Date(job.posted_date).toLocaleDateString() : '-';
      const safeLink = sanitizeUrl(job.apply_link);
      const exp = job.experience && String(job.experience).trim() ? job.experience : '—';
      const matchScore = typeof job.match_score === 'number' ? job.match_score : 0;
      const matchClass = matchScore >= 80 ? 'match-high' : matchScore >= 60 ? 'match-mid' : 'match-low';
      const badgeLabel = job.match_badge || badgeFor(matchScore).label;
      const badgeId    = job.match_badge_id || badgeFor(matchScore).id;
      const roleFamily = job.role_family || '';
      const companyPriority = job.company_priority || '';

      const matchedDeliv = Array.isArray(job.matched_deliverability) ? job.matched_deliverability : [];
      const matchedInfra = Array.isArray(job.matched_infrastructure) ? job.matched_infrastructure : [];
      const missingAll   = Array.isArray(job.missing_keywords) ? job.missing_keywords : [];

      const delivCellText = matchedDeliv.length
        ? matchedDeliv.slice(0, 5).join(', ') + (matchedDeliv.length > 5 ? `, +${matchedDeliv.length - 5}` : '')
        : '—';
      const missingCellText = missingAll.length
        ? missingAll.slice(0, 4).join(', ') + (missingAll.length > 4 ? `, +${missingAll.length - 4}` : '')
        : '—';

      const bd = job.match_breakdown || {};
      const breakdownStr = bd.title != null
        ? `Title ${bd.title} · Core skills ${bd.deliverability} · Other skills ${bd.infrastructure} · Exp ${bd.experience} · Loc ${bd.location}`
        : '';
      const tooltip = [
        job.match_reason ? `Reason: ${job.match_reason}` : '',
        breakdownStr ? `Breakdown: ${breakdownStr}` : '',
        job.company_category ? `Category: ${job.company_category}` : '',
        matchedDeliv.length ? `Core skills: ${matchedDeliv.join(', ')}` : '',
        matchedInfra.length ? `Other skills: ${matchedInfra.join(', ')}` : '',
        missingAll.length ? `Missing: ${missingAll.join(', ')}` : ''
      ].filter(Boolean).join('\n');

      const autoFillEligible = matchScore >= AUTO_APPLY_MIN_SCORE
        && job.match_profile_id === 'email-infrastructure'
        && EMAIL_INFRA_CATEGORIES.has(job.company_category || '');
      const autoFillBtn = (applyStatus === 'unapplied' || !job.apply_status)
        ? (autoFillEligible
            ? `<button class="btn btn-sm btn-primary" onclick="autoFillJob(${job.id}, this)" title="Match ≥ ${AUTO_APPLY_MIN_SCORE} + email-infra category">Auto-Fill</button>`
            : `<button class="btn btn-sm btn-secondary" onclick="autoFillJob(${job.id}, this, true)" title="Match ${matchScore}, ${escHtml(job.match_profile || '')}, category ${escHtml(job.company_category || 'unknown')}. Click to fill anyway">Auto-Fill*</button>`)
        : '';

      const applyBtns = (applyStatus === 'unapplied' || !job.apply_status || applyStatus === 'saved') ? `
        <button class="btn btn-sm btn-info" onclick="saveJob(${job.id})" title="Bookmark for later">Save</button>
        <button class="btn btn-sm btn-success" onclick="markApplied(${job.id})" title="I applied manually" style="margin-left:4px;">Applied</button>
        <button class="btn btn-sm btn-warning" onclick="ignoreJob(${job.id})" style="margin-left:4px;" title="Hide from feed">Ignore</button>
      ` : `<span class="badge badge-${applyStatus}">${applyStatus}</span>`;

      const intel = job.intelligence || {};
      const readyLabel = intel.readiness || '';
      const companyHighlight = intel.companyInfo?.highlight ? ' ★' : '';
      const priorityTag = companyPriority
        ? `<span class="prio prio-${companyPriority.toLowerCase()}">${escHtml(companyPriority)}</span>` : '';

      html += `<tr class="job-row" data-job="${job.id}">
        <td><button class="btn btn-sm btn-secondary" onclick="toggleIntel(${job.id})" title="Intelligence report">▸</button></td>
        <td><span class="match-badge ${matchClass}" title="${escHtml(tooltip)}">${matchScore}%</span></td>
        <td><span class="score-badge badge-${escHtml(badgeId)}">${escHtml(badgeLabel)}</span>
          ${readyLabel ? `<div class="sub">${escHtml(readyLabel)}</div>` : ''}
        </td>
        <td>${roleFamily ? `<span class="role-fam">${escHtml(roleFamily)}</span>` : '<span class="muted">—</span>'}${job.match_profile ? `<div class="sub">${escHtml(job.match_profile)}</div>` : ''}</td>
        <td>
          <a href="${escHtml(safeLink)}" target="_blank" rel="noopener noreferrer">${escHtml(job.job_title)}</a>
          <div class="sub">${escHtml(job.source || '')}${job.company_category ? ` · ${escHtml(job.company_category)}` : ''}</div>
        </td>
        <td>${escHtml(job.company_name)}${companyHighlight} ${priorityTag}</td>
        <td>${escHtml(exp)}</td>
        <td>${escHtml(delivCellText)}</td>
        <td>${escHtml(missingCellText)}</td>
        <td>${escHtml(job.location)}</td>
        <td>${date}</td>
        <td>${applyBtns}</td>
        <td>${autoFillBtn}</td>
      </tr>
      <tr class="intel-panel" id="intel-${job.id}" style="display:none">
        <td></td>
        <td colspan="12">${renderIntelPanel(job, intel)}</td>
      </tr>`;
    }

    html += '</tbody></table></div>';

    const total = data.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const startIdx = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
    const endIdx = Math.min(page * PAGE_SIZE, total);
    html += `
      <div class="pagination">
        <button class="btn btn-primary" ${page <= 1 ? 'disabled' : ''} onclick="loadJobs(${page - 1})">&larr; Prev</button>
        <span class="page-info">Showing ${startIdx}-${endIdx} of ${total} &nbsp;&middot;&nbsp; Page ${page} of ${totalPages}</span>
        <button class="btn btn-primary" ${page >= totalPages ? 'disabled' : ''} onclick="loadJobs(${page + 1})">Next &rarr;</button>
      </div>
    `;

    content.innerHTML = html;
  } catch (error) {
    content.innerHTML = `<div class="alert alert-danger">Error loading jobs: ${escHtml(error.message)}</div>`;
  }
}

async function fetchNewJobs(e) {
  const btn = e ? e.target : document.querySelector('[onclick*="fetchNewJobs"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Fetching...';
  }

  try {
    const data = await API.fetchJobs();
    const empty = data.empty_sources || [];
    alert(`Fetched ${data.fetched || 0} jobs. Total in DB: ${data.total_in_db || 0}`
      + (empty.length ? `\n\nThese sources returned nothing: ${empty.join(', ')}` : ''));
    await loadJobs();
  } catch (error) {
    alert('Error: ' + error.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Fetch New Jobs';
    }
  }
}

// Re-render whichever view is mounted. queue.js sets window.__viewReloader; the
// Jobs dashboard falls back to loadJobs so both pages share the apply actions.
function reloadView() {
  if (typeof window.__viewReloader === 'function') return window.__viewReloader();
  return loadJobs(currentPage);
}

async function skipJob(jobId) {
  try {
    await API.skipJob(jobId);
    await reloadView();
  } catch (error) {
    alert('Error: ' + error.message);
  }
}

async function saveJob(jobId) {
  try {
    await API.saveJob(jobId);
    await reloadView();
  } catch (error) {
    alert('Error: ' + error.message);
  }
}

async function ignoreJob(jobId) {
  try {
    await API.ignoreJob(jobId);
    await reloadView();
  } catch (error) {
    alert('Error: ' + error.message);
  }
}

async function markApplied(jobId) {
  try {
    await API.markApplied(jobId);
    await reloadView();
  } catch (error) {
    alert('Error: ' + error.message);
  }
}

async function autoFillJob(jobId, btn, force = false) {
  if (force && !confirm('This job is outside the automatic fill rules (email roles scoring 80 or more at email companies). Fill the form anyway? You still review and submit it yourself.')) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Opening…'; }
  try {
    const result = await API.autoFill(jobId, { force });
    if (!result.success) throw new Error(result.error || 'Auto-fill failed');
    alert(
      `Filled ${result.filled} fields`
      + (result.resumeUploaded ? ' + resume uploaded' : '')
      + `.\n\n${result.instructions}`
    );
    await reloadView();
  } catch (error) {
    alert('Auto-fill error: ' + error.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = force ? 'Auto-Fill*' : 'Auto-Fill'; }
  }
}

async function tailorResume(jobId, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Tailoring…'; }
  try {
    const r = await API.tailorResumePreview(jobId);
    if (!r.success) throw new Error(r.error || 'tailor failed');
    const tr = r.tailored;
    showTailored(jobId, tr);
  } catch (error) {
    alert('Tailor error: ' + error.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Generate Tailored Resume'; }
  }
}

function showTailored(jobId, tr) {
  const msg = el('p', { className: 'muted', role: 'status' });
  const line = (label, list) => el('p', {}, el('b', { textContent: label + ': ' }), list.join(', ') || 'none');
  let saved = null; // saved once, however many formats are downloaded
  const get = format => async e => {
    const btn = e.target; btn.disabled = true; msg.textContent = 'Preparing your resume...';
    try {
      saved ??= (await must(API.saveResumeVersion(jobId, ''))).version;
      await API.download(API.resumeVersionDownloadUrl(saved.id, format));
      msg.textContent = 'Downloaded. It is also listed on your Profile page.';
    } catch (err) { msg.textContent = err.message; }
    btn.disabled = false;
  };
  const dlg = el('dialog', { className: 'tailor-dialog' },
    el('h3', { textContent: `Resume for ${tr.target.role}, ${tr.target.company}` }),
    line('Skills moved to the front', tr.skills.emphasised),
    line('The job asks for, but your resume does not mention', tr.skills.missingFromJob),
    el('p', { className: 'muted', textContent: 'Only the order changes. Nothing is added to what your resume already says.' }), msg,
    el('div', { className: 'tailor-actions' },
      el('button', { className: 'btn btn-primary', textContent: 'Download PDF', onclick: get('pdf') }),
      el('button', { className: 'btn btn-primary', textContent: 'Download Word', onclick: get('docx') }),
      el('button', { className: 'btn', textContent: 'Close', onclick: () => dlg.close() })));
  dlg.setAttribute('aria-label', 'Tailored resume');
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function renderIntelPanel(job, intel) {
  if (!intel || !intel.recommendation) return '<div class="intel-empty">No intelligence report available.</div>';
  const bd = intel.scoreBreakdown || {};
  const ci = intel.companyInfo || {};
  const max = intel.scoreMax || {};

  const bar = (label, val, max) => {
    const pct = max ? Math.round((val / max) * 100) : 0;
    return `<div class="intel-bar"><span>${escHtml(label)}</span><div class="intel-bar-track"><div class="intel-bar-fill" style="width:${pct}%"></div></div><em>${val}</em></div>`;
  };

  const list = (arr, empty = 'none') => arr && arr.length
    ? arr.map(s => `<span class="chip">${escHtml(s)}</span>`).join(' ')
    : `<span class="muted">${empty}</span>`;

  return `
    <div class="intel-wrap">
      <div class="intel-row">
        <div class="intel-col">
          <h4>Recommendation</h4>
          <div class="intel-rec"><span class="rec-badge rec-${escHtml(String(intel.recommendation).toLowerCase().replace(/\s+/g,'-'))}">${escHtml(intel.recommendation)}</span></div>
          <div class="intel-ready">Readiness: <b>${escHtml(intel.readiness)}</b></div>
          <p class="intel-summary">${escHtml(intel.summary || '')}</p>
        </div>
        <div class="intel-col">
          <h4>Score Breakdown</h4>
          ${bar('Role',            bd.title,           max.title)}
          ${bar('Skill',           bd.skill,           max.skill)}
          ${bar('Company Priority', bd.companyPriority, max.companyPriority)}
          ${bar('Experience',      bd.experience,      max.experience)}
          ${bar('Remote',          bd.remote,          max.remote)}
          ${bar('Location',        bd.location,        max.location)}
          <div class="intel-bar"><span>Category</span><em>${bd.company >= 0 ? '+' : ''}${bd.company}</em></div>
          <div class="intel-total">Total: <b>${bd.total}</b>/100</div>
        </div>
        <div class="intel-col">
          <h4>Company</h4>
          <div>Category: <b>${escHtml(ci.category || 'uncategorized')}</b>${ci.highlight ? ' ★' : ''}</div>
          <div>ATS: <b>${escHtml(ci.ats || '—')}</b></div>
          <div>Priority: <b>${escHtml(ci.priority || '—')}</b></div>
          <div>Verified: <b>${ci.verified ? 'Yes' : 'No'}</b></div>
          <div>Remote friendly: <b>${ci.remoteFriendly ? 'Yes' : 'No'}</b></div>
        </div>
      </div>
      <div class="intel-row">
        <div class="intel-col">
          <h4>Matched Skills (${(intel.matchedSkills || []).length})</h4>
          <div>${list(intel.matchedSkills)}</div>
        </div>
        <div class="intel-col">
          <h4>Missing Skills</h4>
          <div>${list(intel.missingSkills)}</div>
        </div>
        <div class="intel-col">
          <h4>Required Technologies</h4>
          <div>${list(intel.requiredTechnologies, 'none detected')}</div>
          <h4 style="margin-top:8px">Study Topics</h4>
          <div>${list(intel.studyTopics, 'nothing to prep')}</div>
        </div>
      </div>
      <div class="intel-row">
        <div class="intel-col intel-tailor">
          <button class="btn btn-sm btn-primary" onclick="tailorResume(${job.id}, this)">Generate Tailored Resume</button>
          <span class="muted" style="margin-left:8px">Reorders master resume to emphasise matched skills. Never invents anything.</span>
        </div>
      </div>
    </div>
  `;
}

function toggleIntel(jobId) {
  const el = document.getElementById(`intel-${jobId}`);
  if (!el) return;
  el.style.display = (el.style.display === 'none') ? 'table-row' : 'none';
}

function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function sanitizeUrl(url) {
  if (!url) return '#';
  const trimmed = String(url).trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '#';
}

// Only bootstrap the full Jobs dashboard when its table container is present.
// queue.html reuses this file for its shared helpers (escHtml, badgeFor,
// renderIntelPanel, the apply actions) but drives its own loader.
if (document.getElementById('jobsContent')) init();
