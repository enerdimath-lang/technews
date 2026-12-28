function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function render(companies) {
  const content = document.getElementById('content');
  if (!companies.length) {
    content.innerHTML = '<div class="empty">No custom + active companies. Add some via the Companies tab or import a CSV.</div>';
    return;
  }

  const rows = companies.map(c => `
    <tr data-id="${c.id}">
      <td><strong>${escapeHtml(c.name)}</strong></td>
      <td>${escapeHtml(c.hq || '—')}</td>
      <td><a class="url-link" href="${escapeHtml(c.career_url)}" target="_blank" rel="noopener">${escapeHtml(c.career_url)}</a></td>
      <td><input type="text" data-field="job_title" placeholder="e.g. Backend Engineer II"></td>
      <td><input type="text" data-field="job_id" placeholder="e.g. R-1234"></td>
      <td><input type="text" data-field="notes" placeholder="optional"></td>
      <td>
        <button class="btn btn-success btn-sm" data-save="${c.id}">Save</button>
        <div class="row-status" data-status="${c.id}"></div>
      </td>
    </tr>
  `).join('');

  content.innerHTML = `
    <table class="hunt">
      <thead>
        <tr>
          <th>Company</th><th>HQ</th><th>Career URL</th>
          <th>Job Title</th><th>Job ID</th><th>Notes</th><th></th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  content.querySelectorAll('button[data-save]').forEach(btn => {
    btn.addEventListener('click', onSave);
  });
}

async function onSave(ev) {
  const btn = ev.currentTarget;
  const id = btn.dataset.save;
  const tr = btn.closest('tr');
  const get = (f) => tr.querySelector(`input[data-field="${f}"]`).value.trim();
  const status = tr.querySelector(`[data-status="${id}"]`);

  const job_title = get('job_title');
  const job_id = get('job_id');
  const notes = get('notes');

  if (!job_title && !job_id && !notes) {
    status.className = 'row-status err';
    status.textContent = 'Enter at least one field';
    return;
  }

  btn.disabled = true;
  status.className = 'row-status';
  status.textContent = 'Saving…';

  try {
    const data = await API.post('/api/hunt', {
      company_id: Number(id), job_title, job_id, notes
    });
    if (!data.success) throw new Error(data.error || 'save failed');
    status.className = 'row-status ok';
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    status.textContent = `Saved at ${ts}`;
    tr.querySelectorAll('input[data-field]').forEach(i => { i.value = ''; });
  } catch (err) {
    status.className = 'row-status err';
    status.textContent = `Failed: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

async function load() {
  try {
    const data = await API.get('/api/hunt/companies');
    if (!data.success) throw new Error(data.error || 'failed');
    document.getElementById('meta').textContent =
      `${data.count} custom + active companies`;
    render(data.companies);
  } catch (err) {
    document.getElementById('content').innerHTML =
      `<div class="empty" style="color:var(--danger-text)">Failed to load: ${escapeHtml(err.message)}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('exportBtn').addEventListener('click', () => {
    window.location.href = '/api/hunt/excel';
  });
  load();
});
