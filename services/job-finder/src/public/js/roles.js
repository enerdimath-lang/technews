/**
 * Target Roles management UI (Phase 3).
 *
 * Reads/writes /api/roles. Built-in families and user-added roles are shown in
 * one list, grouped by priority. Disabling a built-in tombstones it in the
 * overlay; roleFamilies.js itself is never edited.
 */

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
function qs(id) { return document.getElementById(id); }

let EDITING = null;

function renderStats(d) {
  const roles = d.roles || [];
  const cells = [
    ['Total roles', roles.length],
    ['Enabled', roles.filter(r => r.enabled).length],
    ['High priority', roles.filter(r => r.enabled && r.priority === 'High').length],
    ['Custom', roles.filter(r => r.origin === 'custom').length]
  ];
  qs('stats').innerHTML = cells
    .map(([l, n]) => `<div class="stat"><div class="n">${n}</div><div class="l">${esc(l)}</div></div>`).join('');
}

function rowHtml(r) {
  const pats = (r.patterns || []).slice(0, 2).map(p => `<code>${esc(p)}</code>`).join('<br>');
  const more = (r.patterns || []).length > 2 ? `<br><span class="muted">+${r.patterns.length - 2} more</span>` : '';
  return `<tr>
    <td><strong>${esc(r.label)}</strong><br><span class="origin">${esc(r.origin)}</span></td>
    <td><span class="badge prio-${esc(r.priority)}">${esc(r.priority)}</span></td>
    <td>${r.weight}</td>
    <td>${r.context ? esc(r.context) : '<span class="muted">—</span>'}</td>
    <td>${pats || '<span class="muted">—</span>'}${more}</td>
    <td>${r.enabled ? '<span class="yes">Enabled</span>' : '<span class="no">Disabled</span>'}</td>
    <td style="white-space:nowrap">
      <button class="btn btn-sm" data-act="edit" data-id="${esc(r.id)}">Edit</button>
      <button class="btn btn-sm" data-act="toggle" data-id="${esc(r.id)}">${r.enabled ? 'Disable' : 'Enable'}</button>
    </td>
  </tr>`;
}

let ROLES = [];

function render(d) {
  ROLES = d.roles || [];
  renderStats(d);
  const groups = ['High', 'Medium', 'Low'];
  qs('content').innerHTML = groups.map(g => {
    const rows = ROLES.filter(r => r.priority === g);
    if (!rows.length) return '';
    return `<div class="group"><h3>${g} priority — ${rows.length}</h3>
      <div class="table-wrap"><table class="roles">
        <thead><tr><th>Role</th><th>Priority</th><th>Weight</th><th>Context</th><th>Title patterns</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${rows.map(rowHtml).join('')}</tbody>
      </table></div></div>`;
  }).join('');

  qs('content').querySelectorAll('[data-act]').forEach(b => {
    b.addEventListener('click', () => onAction(b.dataset.act, b.dataset.id));
  });
}

async function onAction(act, id) {
  const role = ROLES.find(r => r.id === id);
  if (!role) return;
  try {
    if (act === 'edit') return openDialog(role);
    if (act === 'toggle') {
      const res = await fetch(`/api/roles/${encodeURIComponent(id)}/enabled`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !role.enabled })
      });
      const d = await res.json();
      if (!d.success) throw new Error(d.error);
      return load();
    }
  } catch (err) {
    alert(`${act} failed: ${err.message}`);
  }
}

function openDialog(role) {
  EDITING = role ? role.id : null;
  const f = qs('frm');
  f.reset();
  qs('dlg-title').textContent = role ? `Edit ${role.label}` : 'Add Target Role';
  qs('dlg-msg').hidden = true;
  qs('derived').textContent = '';
  if (role) {
    f.label.value = role.label;
    f.priority.value = role.priority;
    f.context.value = role.context && ['email', 'messaging'].includes(role.context) ? role.context : '';
    f.patterns.value = (role.patterns || []).join('\n');
  }
  qs('dlg').showModal();
}

function body() {
  const f = qs('frm');
  const patterns = f.patterns.value.split('\n').map(s => s.trim()).filter(Boolean);
  return {
    label: f.label.value.trim(),
    priority: f.priority.value,
    context: f.context.value,
    patterns,
    enabled: true
  };
}

async function preview() {
  const b = body();
  if (!b.label) return showMsg('Role title is required', true);
  try {
    const sample = [
      b.label, `Senior ${b.label}`, `${b.label} II`,
      'Backend Engineer', 'Software Engineer', 'Graphic Designer',
      'Email Deliverability Engineer', 'Marketing Automation Specialist'
    ];
    const res = await fetch('/api/roles/preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: b.label, patterns: b.patterns, titles: sample })
    });
    const d = await res.json();
    if (!d.success) throw new Error(d.error);
    qs('derived').innerHTML = `Pattern: <code>${esc(d.patterns.join(' , '))}</code>`;
    showMsg(`Would match ${d.matches.length}/${sample.length} sample titles: ${d.matches.join(', ') || 'none'}`, false);
  } catch (err) { showMsg(err.message, true); }
}

async function save() {
  const b = body();
  if (!b.label) return showMsg('Role title is required', true);
  try {
    const url = EDITING ? `/api/roles/${encodeURIComponent(EDITING)}` : '/api/roles';
    const res = await fetch(url, {
      method: EDITING ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(b)
    });
    const d = await res.json();
    if (!d.success) throw new Error(d.error);
    showMsg('Saved', false);
    setTimeout(() => { qs('dlg').close(); load(); }, 700);
  } catch (err) { showMsg(err.message, true); }
}

function showMsg(text, isErr) {
  const m = qs('dlg-msg');
  m.textContent = text;
  m.className = `msg ${isErr ? 'err' : 'ok'}`;
  m.hidden = false;
}

async function load() {
  try {
    const d = await API.get('/api/roles');
    if (!d.success) throw new Error(d.error || 'failed');
    render(d);
  } catch (err) {
    qs('content').innerHTML = `<div class="empty" style="color:var(--danger-text)">Failed to load: ${esc(err.message)}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  qs('btn-add').addEventListener('click', () => openDialog(null));
  qs('btn-preview').addEventListener('click', (e) => { e.preventDefault(); preview(); });
  qs('btn-save').addEventListener('click', (e) => { e.preventDefault(); save(); });
  load();
});
