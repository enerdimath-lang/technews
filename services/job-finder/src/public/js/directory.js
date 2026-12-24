/**
 * Company Directory management UI (Phase 2).
 *
 * Talks to /api/companies/directory — the overlay-backed directory that drives
 * ATS/company-portal discovery. Filtering is server-side so this scales to the
 * 1000+ companies the directory is meant to hold.
 */

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

let FACETS = { categories: [], atsOptions: [], priorities: [] };
let EDITING = null;   // name of the company being edited, or null when adding

function qs(id) { return document.getElementById(id); }

function filterParams() {
  const p = new URLSearchParams();
  const map = { search: 'q', category: 'f-category', priority: 'f-priority', ats: 'f-ats',
                verified: 'f-verified', enabled: 'f-enabled', crawlable: 'f-crawlable' };
  for (const [key, id] of Object.entries(map)) {
    const v = qs(id)?.value?.trim();
    if (v) p.set(key, v);
  }
  return p.toString();
}

function renderStats(t) {
  qs('stats').innerHTML = [
    ['Total', t.total], ['Verified', t.verified], ['Enabled', t.enabled], ['Crawlable', t.crawlable]
  ].map(([l, n]) => `<div class="stat"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');
}

function fillSelect(el, values, keepAll = true) {
  if (!el) return;
  const cur = el.value;
  el.innerHTML = (keepAll ? '<option value="">All</option>' : '') +
    values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  el.value = cur;
}

function renderTable(rows) {
  if (!rows.length) {
    qs('content').innerHTML = '<div class="empty">No companies match these filters.</div>';
    return;
  }
  qs('content').innerHTML = `
    <div class="table-wrap"><table class="dir">
      <thead><tr>
        <th>Company</th><th>Category</th><th>Priority</th><th>Country</th><th>Remote</th>
        <th>ATS</th><th>Slug</th><th>Verified</th><th>Enabled</th><th>Actions</th>
      </tr></thead>
      <tbody>${rows.map(rowHtml).join('')}</tbody>
    </table></div>`;

  qs('content').querySelectorAll('[data-act]').forEach(btn => {
    btn.addEventListener('click', () => onAction(btn.dataset.act, btn.dataset.name));
  });
}

function rowHtml(c) {
  return `<tr>
    <td><strong>${esc(c.name)}</strong>${c.careers ? `<br><a class="muted" style="font-size:0.76rem" href="${esc(c.careers)}" target="_blank" rel="noopener">careers ↗</a>` : ''}</td>
    <td>${c.category ? esc(c.category) : '<span class="muted">—</span>'}</td>
    <td><span class="badge prio-${esc(c.priority || 'Low')}">${esc(c.priority || '—')}</span></td>
    <td>${esc(c.country || '—')}</td>
    <td>${c.remoteFriendly ? '<span class="yes">Yes</span>' : '<span class="no">No</span>'}</td>
    <td>${c.ats ? esc(c.ats) : '<span class="muted">custom</span>'}</td>
    <td>${c.slug ? `<code>${esc(c.slug)}</code>` : '<span class="muted">—</span>'}</td>
    <td>${c.verified ? '<span class="yes">Verified</span>' : '<span class="no">No</span>'}</td>
    <td>${c.enabled ? '<span class="yes">Enabled</span>' : '<span class="no">Disabled</span>'}</td>
    <td style="white-space:nowrap">
      <button class="btn btn-sm" data-act="edit" data-name="${esc(c.name)}">Edit</button>
      <button class="btn btn-sm" data-act="verify" data-name="${esc(c.name)}">Verify</button>
      <button class="btn btn-sm" data-act="toggle" data-name="${esc(c.name)}">${c.enabled ? 'Disable' : 'Enable'}</button>
    </td>
  </tr>`;
}

async function onAction(act, name) {
  try {
    if (act === 'edit') {
      const data = await API.get(`/api/companies/directory?search=${encodeURIComponent(name)}`);
      const c = (data.companies || []).find(x => x.name === name);
      if (c) openDialog(c);
      return;
    }
    if (act === 'verify') {
      const res = await fetch(`/api/companies/directory/${encodeURIComponent(name)}/verify`, { method: 'POST' });
      const d = await res.json();
      if (!d.success) throw new Error(d.error);
      alert(d.verification?.ok
        ? `Verified: ${d.verification.ats}:${d.verification.slug} (${d.verification.jobs} jobs on the board)`
        : `Not verified — ${d.verification?.note || 'no live board answered'}`);
      return load();
    }
    if (act === 'toggle') {
      const data = await API.get(`/api/companies/directory?search=${encodeURIComponent(name)}`);
      const c = (data.companies || []).find(x => x.name === name);
      const res = await fetch(`/api/companies/directory/${encodeURIComponent(name)}/enabled`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !c.enabled })
      });
      const d = await res.json();
      if (!d.success) throw new Error(d.error);
      return load();
    }
  } catch (err) {
    alert(`${act} failed: ${err.message}`);
  }
}

function openDialog(company) {
  EDITING = company ? company.name : null;
  const f = qs('frm');
  f.reset();
  qs('dlg-title').textContent = company ? `Edit ${company.name}` : 'Add Company';
  qs('dlg-msg').hidden = true;
  fillSelect(qs('ats-sel'), FACETS.atsOptions, false);
  qs('ats-sel').insertAdjacentHTML('afterbegin', '<option value="">(none / custom)</option>');
  qs('cats').innerHTML = FACETS.categories.map(c => `<option value="${esc(c)}">`).join('');

  if (company) {
    f.name.value = company.name;
    f.category.value = company.category || '';
    f.priority.value = company.priority || 'Medium';
    f.country.value = company.country || '';
    f.remoteFriendly.value = String(company.remoteFriendly !== false);
    f.ats.value = company.ats || '';
    f.slug.value = company.slug || '';
    f.careers.value = company.careers || '';
    f.website.value = company.website || '';
    f.enabled.value = String(company.enabled !== false);
  }
  qs('dlg').showModal();
}

async function submitDialog(withVerify) {
  const f = qs('frm');
  const body = {
    name: f.name.value.trim(),
    category: f.category.value.trim(),
    priority: f.priority.value,
    country: f.country.value.trim(),
    remoteFriendly: f.remoteFriendly.value === 'true',
    ats: f.ats.value,
    slug: f.slug.value.trim(),
    careers: f.careers.value.trim(),
    website: f.website.value.trim(),
    enabled: f.enabled.value === 'true'
  };
  if (!body.name) return showMsg('Company name is required', true);

  try {
    let res, d;
    if (EDITING) {
      res = await fetch(`/api/companies/directory/${encodeURIComponent(EDITING)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      d = await res.json();
      if (!d.success) throw new Error(d.error);
      if (withVerify) {
        const vr = await fetch(`/api/companies/directory/${encodeURIComponent(body.name)}/verify`, { method: 'POST' });
        const vd = await vr.json();
        showMsg(vd.verification?.ok ? `Verified ${vd.verification.ats}:${vd.verification.slug}` : `Saved, but not verified — ${vd.verification?.note || ''}`, !vd.verification?.ok);
      } else showMsg('Saved', false);
    } else {
      res = await fetch(`/api/companies/directory${withVerify ? '?verify=1' : ''}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      d = await res.json();
      if (!d.success) throw new Error(d.error);
      showMsg(d.verification?.ok
        ? `Added and verified: ${d.verification.ats}:${d.verification.slug}`
        : (withVerify ? `Added, but not verified — ${d.verification?.note || ''}` : 'Added'), false);
    }
    setTimeout(() => { qs('dlg').close(); load(); }, 900);
  } catch (err) {
    showMsg(err.message, true);
  }
}

function showMsg(text, isErr) {
  const m = qs('dlg-msg');
  m.textContent = text;
  m.className = `msg ${isErr ? 'err' : 'ok'}`;
  m.hidden = false;
}

async function load() {
  try {
    const data = await API.get(`/api/companies/directory?${filterParams()}`);
    if (!data.success) throw new Error(data.error || 'failed');
    FACETS = data.facets || FACETS;
    fillSelect(qs('f-category'), FACETS.categories);
    fillSelect(qs('f-priority'), FACETS.priorities);
    fillSelect(qs('f-ats'), FACETS.atsOptions);
    renderStats(data.totals);
    renderTable(data.companies || []);
  } catch (err) {
    qs('content').innerHTML = `<div class="empty" style="color:var(--danger-text)">Failed to load: ${esc(err.message)}</div>`;
  }
}

let debounce;
document.addEventListener('DOMContentLoaded', () => {
  qs('q').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(load, 250); });
  ['f-category', 'f-priority', 'f-ats', 'f-verified', 'f-enabled', 'f-crawlable']
    .forEach(id => qs(id).addEventListener('change', load));
  qs('btn-reset').addEventListener('click', () => {
    qs('q').value = '';
    ['f-category', 'f-priority', 'f-ats', 'f-verified', 'f-enabled', 'f-crawlable'].forEach(id => qs(id).value = '');
    load();
  });
  qs('btn-add').addEventListener('click', () => openDialog(null));
  qs('btn-save').addEventListener('click', (e) => { e.preventDefault(); submitDialog(false); });
  qs('btn-save-verify').addEventListener('click', (e) => { e.preventDefault(); submitDialog(true); });
  load();
});
