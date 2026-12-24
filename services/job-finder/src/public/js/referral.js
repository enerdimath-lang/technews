function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  return isNaN(d.getTime()) ? '—' : d.toISOString().slice(0, 10);
}

function scoreBadge(s) {
  const cls = s >= 70 ? 'score-high' : 'score-mid';
  return `<span class="score-badge ${cls}">${s}</span>`;
}

function render(jobs) {
  const content = document.getElementById('content');
  if (!jobs.length) {
    content.innerHTML = '<div class="empty">No referral matches yet. Hit <b>Fetch &amp; Refresh</b> to pull fresh jobs, or lower the threshold in the source.</div>';
    return;
  }

  const rows = jobs.map(j => `
    <tr>
      <td>${escapeHtml(j.company_name)}</td>
      <td>${escapeHtml(j.job_title)}</td>
      <td><code>${escapeHtml(j.job_id)}</code></td>
      <td>${escapeHtml(j.location || 'Remote')}</td>
      <td>${scoreBadge(j.match_score)}</td>
      <td><a class="job-link" href="${escapeHtml(j.apply_link)}" target="_blank" rel="noopener">Open ↗</a></td>
      <td>${fmtDate(j.posted_date)}</td>
    </tr>
  `).join('');

  content.innerHTML = `
    <table class="referral">
      <thead>
        <tr>
          <th>Company</th><th>Job Title</th><th>Job ID</th><th>Location</th>
          <th>Match Score</th><th>Job URL</th><th>Posted</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

async function loadReferralJobs() {
  const content = document.getElementById('content');
  content.innerHTML = '<div class="loading"><div class="spinner"></div><p>Loading referral jobs...</p></div>';
  try {
    const data = await API.get('/api/referral-jobs');
    if (!data.success) throw new Error(data.error || 'failed');
    document.getElementById('meta').textContent =
      `${data.count} jobs · score ≥ ${data.filters.minMatchScore} · ${data.filters.hours}h window`;
    render(data.jobs);
  } catch (err) {
    content.innerHTML = `<div class="empty" style="color:var(--danger-text)">Failed to load: ${escapeHtml(err.message)}</div>`;
  }
}

async function fetchAndRefresh() {
  const btn = document.getElementById('refreshBtn');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Fetching…';
  try {
    const r = await API.post('/api/referral-jobs/fetch');
    if (!r.success) throw new Error(r.error || 'fetch failed');
    await loadReferralJobs();
  } catch (err) {
    alert(`Fetch failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

function exportExcel() {
  window.location.href = '/api/referral-jobs/excel';
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('refreshBtn').addEventListener('click', fetchAndRefresh);
  document.getElementById('exportBtn').addEventListener('click', exportExcel);
  loadReferralJobs();
});
