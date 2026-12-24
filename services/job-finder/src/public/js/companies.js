/**
 * Companies dashboard for the Email Infrastructure Job Platform.
 *
 * Presentation layer only — reads GET /api/companies and toggles active via
 * PATCH /api/companies/:id (unchanged backend). Search, filtering and sorting
 * all run client-side over the loaded list.
 *
 * Column mapping (API field → display):
 *   name            → Company Name
 *   category        → Category      (badge; DB `stack`)
 *   country         → Country       (DB `hq`, ISO-2)
 *   ats             → ATS           (badge)
 *   priority        → Priority      (badge; High / Medium / Low)
 *   verified        → Verified      (✅ / ❌)
 *   remote_friendly → Remote Friendly (🌍 Yes / ❌ No / Unknown)
 *   careers         → Careers URL   (DB `career_url`)
 *   active          → Status        (enable/disable toggle)
 */

// ── Utilities ────────────────────────────────────────────────────────────
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function norm(v) { return String(v ?? '').trim().toLowerCase(); }

// Deterministic colour for a label so a given category / ATS always renders
// the same badge — no per-value hardcoding, and new values still get a colour.
function pickColor(label, palette) {
  const s = norm(label);
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

const CATEGORY_PALETTE = [
  { bg: 'light-dark(#eaf2fb, #1b3157)', fg: 'var(--info-text)' }, { bg: 'light-dark(#e9f7ef, #12382a)', fg: 'var(--ok)' },
  { bg: 'light-dark(#fdf0e6, #40280f)', fg: 'light-dark(#b9600e, #fbb36b)' }, { bg: 'light-dark(#f3ecfb, #2f2348)', fg: 'light-dark(#6b3fa0, #cdb0f5)' },
  { bg: 'light-dark(#fdeef2, #431f2e)', fg: 'light-dark(#b83260, #f7a1c0)' }, { bg: 'light-dark(#e6f6f8, #12333c)', fg: 'light-dark(#0f7b8a, #86dbe8)' },
  { bg: 'light-dark(#fff6e0, #3d3110)', fg: 'light-dark(#8a6d0e, #fcd265)' }, { bg: 'light-dark(#eef1f4, #243044)', fg: 'light-dark(#465569, #c3cad5)' }
];
const ATS_PALETTE = [
  { bg: 'var(--chip)', fg: 'light-dark(#3a4a5e, #c3cad5)' }, { bg: 'light-dark(#e8f0fe, #1b3157)', fg: 'var(--info-text)' },
  { bg: 'light-dark(#eaf6ee, #12382a)', fg: 'var(--ok)' }, { bg: 'light-dark(#f6edf9, #2f2348)', fg: 'light-dark(#6b3fa0, #cdb0f5)' },
  { bg: 'light-dark(#fdefe8, #40280f)', fg: 'light-dark(#b9600e, #fbb36b)' }
];

function categoryBadge(cat) {
  if (!cat) return '<span class="badge-muted">—</span>';
  const c = pickColor(cat, CATEGORY_PALETTE);
  return `<span class="badge" style="background:${c.bg};color:${c.fg}">${escapeHtml(cat)}</span>`;
}

function atsBadge(ats) {
  const label = ats || 'custom';
  const c = pickColor(label, ATS_PALETTE);
  // Title-case for display (greenhouse → Greenhouse) without touching the value.
  const text = label.charAt(0).toUpperCase() + label.slice(1);
  return `<span class="badge" style="background:${c.bg};color:${c.fg}">${escapeHtml(text)}</span>`;
}

const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };
function priorityBadge(p) {
  if (!p) return '<span class="badge-muted">—</span>';
  const cls = { high: 'prio-high', medium: 'prio-medium', low: 'prio-low' }[norm(p)] || 'prio-low';
  return `<span class="prio ${cls}">${escapeHtml(p)}</span>`;
}

function verifiedCell(v) {
  return v ? '✅ Verified' : '❌ Not Verified';
}

function remoteCell(r) {
  if (r === true) return '🌍 Yes';
  if (r === false) return '❌ No';
  return '<span class="badge-muted">Unknown</span>';
}

// ISO-2 country code → flag emoji + code. Falls back to the raw value.
function countryCell(code) {
  if (!code) return '<span class="badge-muted">—</span>';
  const cc = String(code).trim().toUpperCase();
  let flag = '';
  if (/^[A-Z]{2}$/.test(cc)) {
    flag = String.fromCodePoint(...[...cc].map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65));
  }
  return `<span class="flag">${flag}</span>${escapeHtml(cc)}`;
}

function careersCell(url) {
  if (!url) return '<span class="badge-muted">Not Available</span>';
  const label = String(url).replace(/^https?:\/\/(www\.)?/, '');
  return `<a class="careers-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
}

// ── State ────────────────────────────────────────────────────────────────
let ALL = [];
const state = {
  search: '',
  category: '', country: '', ats: '', verified: '', remote: '', priority: '',
  sortKey: 'name', sortDir: 'asc'
};

// Sortable columns → value extractor. Keeps sort logic declarative.
const SORT_ACCESSORS = {
  name:     c => norm(c.name),
  country:  c => norm(c.country),
  category: c => norm(c.category),
  ats:      c => norm(c.ats || 'custom'),
  priority: c => PRIORITY_RANK[norm(c.priority)] || 0,
  verified: c => (c.verified ? 1 : 0)
};

// ── Filtering / searching / sorting ──────────────────────────────────────
function matchesSearch(c) {
  if (!state.search) return true;
  const q = state.search;
  return [c.name, c.category, c.country, c.ats].some(f => norm(f).includes(q));
}

function matchesFilters(c) {
  if (state.category && norm(c.category) !== state.category) return false;
  if (state.country && norm(c.country) !== state.country) return false;
  if (state.ats && norm(c.ats || 'custom') !== state.ats) return false;
  if (state.priority && norm(c.priority) !== state.priority) return false;
  if (state.verified === 'yes' && !c.verified) return false;
  if (state.verified === 'no' && c.verified) return false;
  if (state.remote === 'yes' && c.remote_friendly !== true) return false;
  if (state.remote === 'no' && c.remote_friendly !== false) return false;
  if (state.remote === 'unknown' && c.remote_friendly != null) return false;
  return true;
}

function currentView() {
  const accessor = SORT_ACCESSORS[state.sortKey] || SORT_ACCESSORS.name;
  const dir = state.sortDir === 'desc' ? -1 : 1;
  return ALL
    .filter(c => matchesSearch(c) && matchesFilters(c))
    .sort((a, b) => {
      const av = accessor(a), bv = accessor(b);
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return norm(a.name) < norm(b.name) ? -1 : 1;   // stable tiebreak by name
    });
}

function refreshMeta(view = currentView()) {
  const activeShown = view.filter(c => c.active).length;
  document.getElementById('meta').textContent =
    `Showing ${view.length} of ${ALL.length} companies · ${activeShown} active`;
}

function applyView() {
  const view = currentView();
  renderTable(view);
  refreshMeta(view);
}

// ── Rendering ────────────────────────────────────────────────────────────
const COLUMNS = [
  { key: 'name',     label: 'Company', sortable: true },
  { key: 'category', label: 'Category', sortable: true },
  { key: 'country',  label: 'Country', sortable: true },
  { key: 'ats',      label: 'ATS', sortable: true },
  { key: 'priority', label: 'Priority', sortable: true },
  { key: 'verified', label: 'Verified', sortable: true },
  { key: null,       label: 'Remote Friendly' },
  { key: null,       label: 'Careers URL' },
  { key: null,       label: 'Status' }
];

function renderTable(companies) {
  const content = document.getElementById('content');
  if (!ALL.length) {
    content.innerHTML = '<div class="empty">No tracked companies yet. Seed via <code>npm run db:seed:companies</code>.</div>';
    return;
  }

  const head = COLUMNS.map(col => {
    if (!col.sortable) return `<th>${col.label}</th>`;
    const sorted = state.sortKey === col.key;
    const arrow = sorted ? (state.sortDir === 'asc' ? '▲' : '▼') : '↕';
    return `<th class="sortable ${sorted ? 'sorted' : ''}" data-sort="${col.key}">${col.label}<span class="arrow">${arrow}</span></th>`;
  }).join('');

  const rows = companies.map(c => `
    <tr data-id="${c.id}">
      <td class="col-name"><strong>${escapeHtml(c.name)}</strong></td>
      <td>${categoryBadge(c.category)}</td>
      <td>${countryCell(c.country)}</td>
      <td>${atsBadge(c.ats)}</td>
      <td>${priorityBadge(c.priority)}</td>
      <td>${verifiedCell(c.verified)}</td>
      <td>${remoteCell(c.remote_friendly)}</td>
      <td>${careersCell(c.careers)}</td>
      <td>
        <label class="switch">
          <input type="checkbox" ${c.active ? 'checked' : ''} data-id="${c.id}">
          <span class="slider"></span>
        </label>
      </td>
    </tr>
  `).join('');

  content.innerHTML = companies.length
    ? `<div class="table-wrap"><table class="companies"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
    : '<div class="empty">No companies match the current filters.</div>';

  content.querySelectorAll('th.sortable').forEach(th => th.addEventListener('click', onSort));
  content.querySelectorAll('input[type=checkbox][data-id]').forEach(cb =>
    cb.addEventListener('change', onToggleActive));
}

// Populate a <select> with unique, sorted values pulled from the data.
function fillSelect(id, values, formatter = v => v) {
  const sel = document.getElementById(id);
  const uniq = [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
  for (const v of uniq) {
    const opt = document.createElement('option');
    opt.value = norm(v);
    opt.textContent = formatter(v);
    sel.appendChild(opt);
  }
}

function renderToolbar() {
  document.querySelector('.container h2').insertAdjacentHTML('afterend', `
    <div class="toolbar">
      <div class="search-row">
        <input type="search" id="search" placeholder="Search by company, category, country or ATS…" autocomplete="off">
      </div>
      <div class="filters">
        <div class="field"><label>Category</label><select id="f-category"><option value="">All</option></select></div>
        <div class="field"><label>Country</label><select id="f-country"><option value="">All</option></select></div>
        <div class="field"><label>ATS</label><select id="f-ats"><option value="">All</option></select></div>
        <div class="field"><label>Priority</label><select id="f-priority"><option value="">All</option></select></div>
        <div class="field"><label>Verified</label><select id="f-verified">
          <option value="">All</option><option value="yes">✅ Verified</option><option value="no">❌ Not Verified</option>
        </select></div>
        <div class="field"><label>Remote Friendly</label><select id="f-remote">
          <option value="">All</option><option value="yes">🌍 Yes</option><option value="no">❌ No</option><option value="unknown">Unknown</option>
        </select></div>
        <div class="field actions"><button class="btn-reset" id="reset">Reset filters</button></div>
      </div>
    </div>
  `);

  fillSelect('f-category', ALL.map(c => c.category));
  fillSelect('f-country', ALL.map(c => c.country), v => String(v).toUpperCase());
  fillSelect('f-ats', ALL.map(c => c.ats || 'custom'), v => v.charAt(0).toUpperCase() + v.slice(1));
  fillSelect('f-priority', ALL.map(c => c.priority));

  const bind = (id, key) => {
    const el = document.getElementById(id);
    el.addEventListener('input', () => { state[key] = norm(el.value); applyView(); });
  };
  bind('search', 'search');
  bind('f-category', 'category');
  bind('f-country', 'country');
  bind('f-ats', 'ats');
  bind('f-priority', 'priority');
  bind('f-verified', 'verified');
  bind('f-remote', 'remote');

  document.getElementById('reset').addEventListener('click', () => {
    Object.assign(state, { search: '', category: '', country: '', ats: '', verified: '', remote: '', priority: '' });
    document.getElementById('search').value = '';
    ['f-category', 'f-country', 'f-ats', 'f-priority', 'f-verified', 'f-remote']
      .forEach(id => { document.getElementById(id).value = ''; });
    applyView();
  });
}

// ── Interactions ─────────────────────────────────────────────────────────
function onSort(ev) {
  const key = ev.currentTarget.dataset.sort;
  if (state.sortKey === key) {
    state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
  } else {
    state.sortKey = key;
    state.sortDir = 'asc';
  }
  applyView();
}

async function onToggleActive(ev) {
  const cb = ev.currentTarget;
  const id = cb.dataset.id;
  const next = cb.checked;
  cb.disabled = true;
  try {
    const res = await fetch(`/api/companies/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: next })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'update failed');
    const row = ALL.find(c => String(c.id) === String(id));
    if (row) row.active = next;   // keep local state in sync for the meta count
    refreshMeta();
  } catch (err) {
    cb.checked = !next; // revert
    alert(`Toggle failed: ${err.message}`);
  } finally {
    cb.disabled = false;
  }
}

// ── Load ─────────────────────────────────────────────────────────────────
async function load() {
  try {
    const data = await API.get('/api/companies');
    if (!data.success) throw new Error(data.error || 'failed');
    ALL = data.companies || [];
    if (!ALL.length) { renderTable([]); document.getElementById('meta').textContent = '0 companies'; return; }
    renderToolbar();
    applyView();
  } catch (err) {
    document.getElementById('content').innerHTML =
      `<div class="empty" style="color:var(--danger-text)">Failed to load: ${escapeHtml(err.message)}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', load);
