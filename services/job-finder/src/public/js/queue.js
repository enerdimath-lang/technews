/**
 * Daily Apply Queue page.
 *
 * Renders GET /api/jobs/daily-queue — the top N unapplied, still-in-scope jobs
 * by match score. Reuses the shared helpers loaded from js/jobs.js (escHtml,
 * sanitizeUrl, badgeFor, the Save/Applied/Ignore/Auto-Fill actions, and the
 * intelligence expander). Setting window.__viewReloader lets those shared
 * actions refresh THIS view after an apply/save/ignore.
 */

window.__viewReloader = loadQueue;

// Mirrors APPLIED_DB_STATUSES in src/config/applicationStatus.js — a job in any
// of these has had an application actually sent.
const APPLIED_STATUSES = new Set([
  'applied', 'submitted', 'recruiter-viewed', 'recruiter-replied',
  'interview', 'technical-interview', 'hr-screening',
  'manager-interview', 'final-interview', 'offer', 'rejected'
]);

// Opening the apply link is deliberately NOT an application — it only opens the
// employer's page. Nothing is recorded until "Mark as Applied" is confirmed.
function noteOpened() { /* intentionally no state change */ }

function today() { return localDay(); }
function plusDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localDay(d);
}

/** "Mark as Applied" — collects the applied date, follow-up date and notes. */
function openApplyDialog(btn) {
  const { job: jobId, title, company } = btn.dataset;
  const dlg = document.getElementById('applyDialog');
  document.getElementById('ad-job').value = jobId;
  document.getElementById('ad-title').textContent = `${title} — ${company}`;
  document.getElementById('ad-applied').value = today();
  document.getElementById('ad-followup').value = plusDays(7);
  document.getElementById('ad-notes').value = '';
  const msg = document.getElementById('ad-msg');
  msg.hidden = true;
  dlg.showModal();
}

async function submitApplyDialog() {
  const jobId = document.getElementById('ad-job').value;
  const msg = document.getElementById('ad-msg');
  const body = {
    applied_at: document.getElementById('ad-applied').value || undefined,
    notes: document.getElementById('ad-notes').value || undefined
  };
  const fu = document.getElementById('ad-followup').value;
  if (fu) body.follow_up_date = fu;

  try {
    let res = await fetch(`/api/applications/${jobId}/applied`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    let d = await res.json();

    // Follow-up dates need the opt-in migration. Rather than lose the
    // application, record it without the follow-up and say so plainly.
    if (!d.success && d.code === 'MIGRATION_REQUIRED' && body.follow_up_date) {
      delete body.follow_up_date;
      res = await fetch(`/api/applications/${jobId}/applied`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      d = await res.json();
      if (d.success) {
        msg.textContent = 'Recorded as applied. Follow-up date NOT saved — run: npm run db:migrate:applications';
        msg.className = 'ad-msg warn';
        msg.hidden = false;
        setTimeout(() => { document.getElementById('applyDialog').close(); loadQueue(); }, 2600);
        return;
      }
    }
    if (!d.success) throw new Error(d.error || 'failed');

    msg.textContent = 'Recorded as applied.';
    msg.className = 'ad-msg ok';
    msg.hidden = false;
    setTimeout(() => { document.getElementById('applyDialog').close(); loadQueue(); }, 800);
  } catch (err) {
    msg.textContent = err.message;
    msg.className = 'ad-msg err';
    msg.hidden = false;
  }
}

async function loadQueue() {
  const content = document.getElementById('queueContent');
  content.innerHTML = '<div class="loading"><div class="spinner"></div><p>Building your queue...</p></div>';

  const size   = document.getElementById('sizeFilter')?.value || '15';
  const region = document.getElementById('regionFilter')?.value || '';

  try {
    const params = { limit: size };
    if (region) params.region = region;
    const profile = document.getElementById('profileFilter')?.value;
    if (profile) params.profile = profile;
    const data = await API.getDailyQueue(params);

    const byBadge = data.byBadge || {};
    document.getElementById('queueStats').innerHTML = `
      <div class="stat-card"><div class="number">${data.count || 0}</div><div class="label">In Queue</div></div>
      <div class="stat-card"><div class="number">${byBadge['Apply Now'] || 0}</div><div class="label">Apply Now (90+)</div></div>
      <div class="stat-card"><div class="number">${byBadge['High Priority'] || 0}</div><div class="label">High Priority (80–89)</div></div>
      <div class="stat-card"><div class="number">${byBadge['Good Match'] || 0}</div><div class="label">Good Match (70–79)</div></div>
      <div class="stat-card"><div class="number">${data.eligibleTotal || 0}</div><div class="label">Eligible (≥ ${data.minScore})</div></div>
    `;

    if (!data.jobs || data.jobs.length === 0) {
      content.innerHTML = '<div class="alert alert-info">Queue is empty — no unapplied jobs at or above the match threshold. Fetch new jobs from the Jobs page, or widen the window.</div>';
      return;
    }

    content.innerHTML = data.jobs.map((job, i) => renderQueueCard(job, i + 1)).join('');
  } catch (error) {
    content.innerHTML = `<div class="alert alert-danger">Error loading queue: ${escHtml(error.message)}</div>`;
  }
}

function renderQueueCard(job, rank) {
  const score = typeof job.match_score === 'number' ? job.match_score : 0;
  const badgeId = job.match_badge_id || badgeFor(score).id;
  const badgeLabel = job.match_badge || badgeFor(score).label;
  const safeLink = sanitizeUrl(job.apply_link);
  const intel = job.intelligence || {};
  const priority = job.company_priority || '';
  const matchedDeliv = Array.isArray(job.matched_deliverability) ? job.matched_deliverability : [];

  // The queue already excludes anything applied to, so a job here is either
  // untouched or merely Saved/Selected. Applied jobs can still appear briefly
  // in a stale view, so the "Already Applied" state is rendered defensively.
  const applyStatus = job.apply_status || '';
  const alreadyApplied = APPLIED_STATUSES.has(applyStatus);

  const actions = alreadyApplied
    ? `<span class="applied-flag">Already Applied</span>
       <a class="btn btn-sm" href="/applications.html?job=${job.id}">View application</a>`
    : `
      <a class="btn btn-sm btn-primary" href="${escHtml(safeLink)}" target="_blank" rel="noopener noreferrer"
         onclick="noteOpened(${job.id})">Apply Now</a>
      <button class="btn btn-sm btn-success" data-job="${job.id}" data-title="${escHtml(job.job_title)}" data-company="${escHtml(job.company_name || '')}" onclick="openApplyDialog(this)">Mark as Applied</button>
      <button class="btn btn-sm btn-info" onclick="saveJob(${job.id})">Save</button>
      <button class="btn btn-sm btn-warning" onclick="ignoreJob(${job.id})">Ignore</button>
      ${applyStatus ? `<span class="chip">${escHtml(applyStatus)}</span>` : ''}
    `;

  return `
    <div class="queue-card">
      <div class="queue-rank">#${rank}</div>
      <div class="queue-main">
        <div class="queue-head">
          <span class="score-badge badge-${escHtml(badgeId)}">${escHtml(badgeLabel)} · ${score}%</span>
          ${job.match_profile ? `<span class="chip">${escHtml(job.match_profile)}</span>` : ''}
          ${job.role_family ? `<span class="role-fam">${escHtml(job.role_family)}</span>` : ''}
          ${priority ? `<span class="prio prio-${priority.toLowerCase()}">${escHtml(priority)} priority</span>` : ''}
        </div>
        <a class="queue-title" href="${escHtml(safeLink)}" target="_blank" rel="noopener noreferrer">${escHtml(job.job_title)}</a>
        <div class="sub">${escHtml(job.company_name || '')}${job.company_category ? ` · ${escHtml(job.company_category)}` : ''} · ${escHtml(job.location || '')} · ${escHtml(job.experience || '')}</div>
        ${intel.summary ? `<p class="queue-summary">${escHtml(intel.summary)}</p>` : ''}
        ${matchedDeliv.length ? `<div class="queue-skills">${matchedDeliv.slice(0, 8).map(s => `<span class="chip">${escHtml(s)}</span>`).join(' ')}</div>` : ''}
      </div>
      <div class="queue-actions">${actions}</div>
    </div>
  `;
}

document.getElementById('sizeFilter')?.addEventListener('change', loadQueue);
document.getElementById('profileFilter')?.addEventListener('change', loadQueue);
document.getElementById('regionFilter')?.addEventListener('change', loadQueue);

loadQueue();
