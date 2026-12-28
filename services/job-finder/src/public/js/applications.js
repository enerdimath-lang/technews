/**
 * Application tracking page (Phase 6).
 *
 * Lists every recorded application with the job context that explains WHY it was
 * worth applying to, and lets each record's status / applied date / follow-up
 * date / notes be edited. Nothing here submits an application.
 */

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
function qs(id) { return document.getElementById(id); }
// Plain dates stay as they are; timestamps are shown as the local day.
function fmtDate(v) { return !v ? '' : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : localDay(v); }
function scoreClass(n) { return n >= 90 ? 'sc-90' : n >= 80 ? 'sc-80' : 'sc-70'; }

let META = { statuses: [], extendedEnabled: false };
let ROWS = [];
let CURRENT = null;

function filterQuery() {
  const p = new URLSearchParams();
  const status = qs('f-status').value;
  if (status) p.set('status', status);
  if (qs('f-score').value) p.set('minScore', qs('f-score').value);
  if (qs('f-company').value.trim()) p.set('company', qs('f-company').value.trim());
  if (qs('f-role').value) p.set('role', qs('f-role').value);
  if (qs('f-from').value) p.set('dateFrom', qs('f-from').value);
  if (qs('f-to').value) p.set('dateTo', qs('f-to').value);
  return p.toString();
}

async function loadMeta() {
  const d = await API.get('/api/applications/meta');
  if (!d.success) return;
  META = d;
  qs('f-status').innerHTML = '<option value="">All</option>' +
    d.statuses.map(s => `<option value="${esc(s.db)}">${esc(s.label)}</option>`).join('');
  if (!d.extendedEnabled) {
    const w = qs('migrationWarning');
    w.innerHTML = `Follow-up dates and the stages <strong>${d.unavailable.map(u => esc(u.label)).join(', ')}</strong> `
      + `are unavailable on this database. Enable them with <code>${esc(d.migrationCommand)}</code>. `
      + `Everything else works now; nothing is silently dropped.`;
    w.hidden = false;
  }
}

async function loadMetrics() {
  const d = await API.get('/api/applications/metrics');
  if (!d.success) return;
  const m = d.metrics;
  let queueCount = '—';
  try {
    const q = await API.get('/api/jobs/daily-queue');
    if (q.success) queueCount = q.count;
  } catch { /* queue is optional context here */ }

  qs('metrics').innerHTML = [
    ["Today's Queue", queueCount],
    ['Applied Today', m.appliedToday],
    ['This Week', m.applicationsWeek],
    ['This Month', m.applicationsMonth],
    ['Recruiter Replies', m.recruiterReplies],
    ['Interviews', m.interviews],
    ['Offers', m.offers],
    ['Rejected', m.rejected],
    ['Avg Match Score', m.avgMatchScore ? `${m.avgMatchScore}%` : '—']
  ].map(([l, n]) => `<div class="metric"><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div></div>`).join('');
}

function rowHtml(a) {
  return `<tr data-job="${a.job_id}">
    <td><strong>${esc(a.company_name)}</strong>${a.company_priority ? `<br><span class="muted" style="font-size:.74rem">${esc(a.company_priority)} priority</span>` : ''}</td>
    <td>${esc(a.job_title)}${a.role_family ? `<br><span class="muted" style="font-size:.74rem">${esc(a.role_family)}</span>` : ''}</td>
    <td class="sc ${scoreClass(a.match_score)}">${a.match_score}%</td>
    <td><span class="st">${esc(a.status_label)}</span></td>
    <td>${esc(fmtDate(a.applied_at)) || '<span class="muted">—</span>'}</td>
    <td>${esc(fmtDate(a.follow_up_date)) || '<span class="muted">—</span>'}</td>
    <td>${a.apply_link ? `<a href="${/^https?:/i.test(a.apply_link) ? esc(a.apply_link) : '#'}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">open ↗</a>` : '<span class="muted">—</span>'}</td>
    <td class="note-cell" title="${esc(a.notes)}">${esc(a.notes) || '<span class="muted">—</span>'}</td>
  </tr>`;
}

async function load() {
  try {
    const d = await API.get(`/api/applications?${filterQuery()}`);
    if (!d.success) throw new Error(d.error || 'failed');
    ROWS = d.applications || [];

    const roleSel = qs('f-role');
    const cur = roleSel.value;
    roleSel.innerHTML = '<option value="">All</option>' +
      (d.roles || []).map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
    roleSel.value = cur;

    qs('content').innerHTML = ROWS.length ? `
      <div class="table-wrap"><table class="apps">
        <thead><tr>
          <th>Company</th><th>Job Title</th><th>Match</th><th>Status</th>
          <th>Applied</th><th>Follow-up</th><th>URL</th><th>Notes</th>
        </tr></thead>
        <tbody>${ROWS.map(rowHtml).join('')}</tbody>
      </table></div>`
      : '<div class="alert alert-info">No applications match these filters.</div>';

    qs('content').querySelectorAll('tr[data-job]').forEach(tr => {
      tr.addEventListener('click', () => openDetail(tr.dataset.job));
    });
  } catch (err) {
    qs('content').innerHTML = `<div class="alert alert-danger">Failed to load: ${esc(err.message)}</div>`;
  }
}

async function openDetail(jobId) {
  try {
    const d = await API.get(`/api/applications/${jobId}/detail`);
    if (!d.success) throw new Error(d.error);
    const a = d.application;
    CURRENT = a;

    qs('d-title').textContent = `${a.job_title}`;
    qs('d-sub').textContent = `${a.company_name}${a.company_category ? ' · ' + a.company_category : ''} · ${a.match_score}% ${a.match_badge}`;
    qs('d-apply-link').href = /^https?:/i.test(a.apply_link) ? a.apply_link : '#';
    qs('d-msg').hidden = true;

    const kv = (k, v) => `<div class="kv"><div class="k">${esc(k)}</div><div class="v">${esc(v || '—')}</div></div>`;
    // Internal stages ("submitted", "ignored" …) are not offered, but the current
    // one must be listed or saving a note would silently change it.
    const choices = META.statuses.some(s => s.db === a.status) ? META.statuses
      : [{ db: a.status, label: a.status_label }, ...META.statuses];
    const statusOpts = choices
      .map(s => `<option value="${esc(s.db)}"${s.db === a.status ? ' selected' : ''}>${esc(s.label)}</option>`).join('');

    qs('d-body').innerHTML = `
      <div class="grid">
        ${kv('Role family', a.role_family)}
        ${kv('Company priority', a.company_priority)}
        ${kv('Location', a.location)}
        ${kv('Remote', a.remote ? 'Yes' : 'No')}
        ${kv('Posted', fmtDate(a.posted_date))}
        ${kv('Source', a.source)}
      </div>

      <div class="sec"><h4>Why this scored ${a.match_score}%</h4>
        <div class="muted" style="font-size:.85rem">${esc(a.match_reason)}</div></div>

      <div class="sec"><h4>Matched skills</h4>
        ${(a.matched_skills || []).length
          ? a.matched_skills.map(s => `<span class="chip chip-y">${esc(s)}</span>`).join('')
          : '<span class="muted">none recorded</span>'}</div>

      <div class="sec"><h4>Missing skills</h4>
        ${(a.missing_skills || []).length
          ? a.missing_skills.slice(0, 24).map(s => `<span class="chip chip-n">${esc(s)}</span>`).join('')
          : '<span class="muted">none</span>'}</div>

      <div class="sec"><h4>Job description</h4>
        <div class="jd">${esc((a.description || '').slice(0, 6000)) || 'No description captured for this posting.'}</div></div>

      <div class="edit">
        <div><label>Status</label><select id="d-status">${statusOpts}</select></div>
        <div><label>Applied date</label><input type="date" id="d-applied" value="${esc(fmtDate(a.applied_at))}"></div>
        <div><label>Follow-up date</label>
          <input type="date" id="d-followup" value="${esc(fmtDate(a.follow_up_date))}" ${META.extendedEnabled ? '' : 'disabled title="needs npm run db:migrate:applications"'}></div>
        <div class="full"><label>Notes</label><textarea id="d-notes" rows="3">${esc(a.notes)}</textarea></div>
      </div>`;

    qs('detail').showModal();
  } catch (err) {
    alert(`Could not open application: ${err.message}`);
  }
}

async function saveDetail() {
  if (!CURRENT) return;
  const msg = qs('d-msg');
  const body = {
    status: qs('d-status').value,
    applied_at: qs('d-applied').value || null,
    notes: qs('d-notes').value
  };
  const fu = qs('d-followup');
  if (META.extendedEnabled) body.follow_up_date = fu.value || null;

  try {
    const res = await fetch(`/api/applications/${CURRENT.job_id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const d = await res.json();
    if (!d.success) throw new Error(d.error || 'failed');
    msg.textContent = 'Saved.';
    msg.className = 'ok';
    msg.hidden = false;
    await Promise.all([load(), loadMetrics()]);
    setTimeout(() => qs('detail').close(), 700);
  } catch (err) {
    msg.textContent = err.message;
    msg.className = 'err';
    msg.hidden = false;
  }
}

let debounce;
document.addEventListener('DOMContentLoaded', async () => {
  await loadMeta();
  ['f-status', 'f-score', 'f-role', 'f-from', 'f-to'].forEach(id => qs(id).addEventListener('change', load));
  qs('f-company').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(load, 250); });
  qs('f-reset').addEventListener('click', (e) => {
    e.preventDefault();
    ['f-status', 'f-score', 'f-role', 'f-from', 'f-to', 'f-company'].forEach(id => qs(id).value = '');
    load();
  });
  qs('d-save').addEventListener('click', (e) => { e.preventDefault(); saveDetail(); });
  qs('d-close').addEventListener('click', (e) => { e.preventDefault(); qs('detail').close(); });

  await Promise.all([loadMetrics(), load()]);

  // Deep link from the queue: /applications.html?job=123
  const jobParam = new URLSearchParams(location.search).get('job');
  if (jobParam) openDetail(jobParam);
});
