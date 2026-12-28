const $ = id => document.getElementById(id);
const SERIES = [['applied', 'Applications sent'], ['replies', 'Applications with a reply'], ['interviews', 'Applications with an interview'], ['emails', 'Outreach emails sent'], ['emailReplies', 'Outreach emails answered']];
const day = d => new Date(`${d}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const when = d => d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never';
const cells = (tag, list) => el('tr', {}, ...list.map(c => c instanceof Node ? c : el(tag, { textContent: c })));

/** A round top for the axis that splits into two whole steps. */
const ceiling = max => { for (let p = 1; ; p *= 10) for (const n of [2, 4, 10]) if (n * p >= max) return n * p; };

function showTip(col, value, label) {
  const tip = $('tip'), r = col.getBoundingClientRect();
  tip.replaceChildren(el('b', { textContent: value }), ` ${label}`);
  tip.hidden = false;
  tip.style.left = `${Math.max(4, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, document.documentElement.clientWidth - tip.offsetWidth - 4))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 6}px`;
}

function chart(weeks, key, title) {
  const total = weeks.reduce((n, w) => n + w[key], 0), top = ceiling(Math.max(...weeks.map(w => w[key])));
  const box = el('section', { className: 'panel' }, el('h3', { textContent: title }), el('div', { className: 'total', textContent: total.toLocaleString() }));
  if (!total) { box.append(el('p', { className: 'quiet', textContent: 'None in this period.' })); return box; }
  const plot = el('div', { className: 'plot' });
  plot.setAttribute('role', 'group'); plot.setAttribute('aria-label', `${title} per week`);
  for (const v of [top / 2, top]) plot.append(el('div', { className: 'tick', style: `bottom:${v / top * 100}%` }, el('span', { textContent: v.toLocaleString() })));
  for (const w of weeks) {
    const col = el('div', { className: 'col', tabIndex: 0 }, el('i', { style: `height:${w[key] / top * 100}%` }));
    const label = `in the week of ${day(w.week)}`;
    col.setAttribute('role', 'img'); col.setAttribute('aria-label', `${w[key]} ${label}`);
    col.onpointerenter = col.onfocus = () => showTip(col, w[key], label);
    col.onpointerleave = col.onblur = () => { $('tip').hidden = true; };
    plot.append(col);
  }
  box.append(plot, el('div', { className: 'weeks' }, el('span', { textContent: day(weeks[0].week) }), el('span', { textContent: day(weeks.at(-1).week) })));
  return box;
}

async function loadCharts() {
  $('charts').classList.add('busy');
  const { weeks, historySince } = await must(API.get(`/api/insights/weekly?weeks=${$('weeks').value}`));
  $('charts').replaceChildren(...SERIES.map(([k, t]) => chart(weeks, k, t)));
  $('charts').classList.remove('busy');
  $('since').textContent = `Each bar is one week, starting Monday. ${historySince ? `Replies and interviews on applications are counted from ${day(new Intl.DateTimeFormat('en-CA', { dateStyle: 'short' }).format(new Date(historySince)))}, when the app began recording them.` : 'Replies and interviews are counted as you update your applications.'}`;
  $('numbers').replaceChildren(el('thead', {}, cells('th', ['Week of', ...SERIES.map(s => s[1])])), el('tbody', {}, ...weeks.toReversed().map(w => cells('td', [day(w.week), ...SERIES.map(([k]) => w[k])]))));
}

const STATE = { ok: '✓ Working', partial: '! Partly working', empty: '! No jobs returned', failing: '✕ Failing', unchecked: 'Not checked yet' };
async function loadSources() {
  const { sources } = await must(API.get('/api/insights/sources'));
  const order = ['failing', 'empty', 'partial', 'ok', 'unchecked'];
  sources.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.name.localeCompare(b.name));
  const good = sources.filter(s => s.state === 'ok' || s.state === 'partial').length, checked = sources.some(s => s.lastRun);
  $('sourceNote').textContent = checked ? `${good} of ${sources.length} sources returned jobs last time.` : 'Results appear after the next fetch. Use "Fetch New Jobs" on the Jobs page.';
  $('sources').replaceChildren(el('thead', {}, cells('th', ['Source', 'State', 'Jobs, last run', 'Last worked', 'Recent runs, oldest first', 'Problem'])),
    el('tbody', {}, ...sources.map(s => cells('td', [s.name, el('td', {}, el('span', { className: `state s-${s.state}`, textContent: STATE[s.state] })), s.jobs ?? '', when(s.lastWorked), el('td', { className: 'num', textContent: s.recent.join(', ') }), el('td', { className: 'wrap', textContent: s.error || '' })]))));
}

async function loadBackups() {
  const b = await must(API.get('/api/insights/backups'));
  const size = n => n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1000)} KB`;
  $('backups').replaceChildren(
    ...(b.error ? [el('div', { className: 'alert alert-danger', textContent: `The last backup failed: ${b.error}` })] : []),
    el('p', { textContent: b.backups.length ? `Made once a day while the app runs. The newest ${b.keep} are kept in ${b.folder}` : `No backups yet. They will be saved in ${b.folder}` }),
    ...(b.backups.length ? [el('ul', { style: 'margin:0.5rem 0 0 1.2rem' }, ...b.backups.slice(0, 5).map(x => el('li', { textContent: `${when(x.at)}, ${size(x.bytes)}` })))] : []));
}

$('weeks').onchange = () => loadCharts().catch(fail('charts'));
$('backupNow').onclick = async e => {
  e.target.disabled = true; e.target.textContent = 'Backing up...';
  await must(API.post('/api/insights/backups')).catch(() => {}); // the reason is shown by loadBackups
  await loadBackups().catch(fail('backups'));
  e.target.disabled = false; e.target.textContent = 'Back up now';
};
const fail = id => err => { $(id).classList.remove('busy'); $(id).replaceChildren(el('div', { className: 'alert alert-danger', textContent: err.message })); };
loadCharts().catch(fail('charts'));
loadSources().catch(fail('sourceNote'));
loadBackups().catch(fail('backups'));
