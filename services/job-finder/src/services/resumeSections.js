/**
 * Splits resume text into sections without rewording anything. Returns null when
 * the layout is not understood, so callers can fall back to the saved profile.
 */
const HEADINGS = [
  ['summary',    /^(professional |career |executive )?(summary|profile|objective)$/i],
  ['experience', /^((work|professional|relevant) )?experience$|^(employment|work)( history)?$/i],
  ['projects',   /^((key|personal|academic|selected) )?projects$/i],
  ['skills',     /^((technical|key|core|professional) )?skills$/i],
  ['education',  /^education(al background)?$/i],
  ['extra',      /^(certifications?|awards?|achievements|languages|publications|volunteering|interests)( (and|&) \w+)?$/i]
];
const BULLET = /^[•●▪◦‣*–-]\s+/;
const DATES = /\b(19|20)\d{2}\b\s*(–|—|-|to)\s*.*(\b(19|20)\d{2}\b|present|current|now)|\b(19|20)\d{2}\s*$/i;
const RANGE = /\b(19|20)\d{2}\b\s*(–|—|-|to)\s*.*(\b(19|20)\d{2}\b|present|current|now)/i;

const parts = line => line.split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);

/** Groups lines into { head: [], bullets: [] }, joining bullets that wrap. */
function entries(lines) {
  const out = [];
  let cur = null;
  lines.forEach((line, i) => {
    if (BULLET.test(line)) {
      if (!cur) out.push(cur = { head: [], bullets: [] });
      cur.bullets.push(line.replace(BULLET, ''));
      return;
    }
    const next = lines[i + 1] || '';
    const isHead = line.includes('|') || RANGE.test(line) || (!BULLET.test(next) && RANGE.test(next));
    if (cur?.bullets.length && !isHead) { cur.bullets[cur.bullets.length - 1] += ` ${line}`; return; }
    if (!cur || cur.bullets.length) out.push(cur = { head: [], bullets: [] });
    cur.head.push(line);
  });
  return out;
}

function toJob({ head, bullets }) {
  const bits = head.flatMap(parts);
  const at = bits.findIndex(b => RANGE.test(b));
  const dates = at < 0 ? '' : bits.splice(at, 1)[0];
  return { role: bits[0] || '', company: bits.slice(1).join(', '), dates, bullets };
}

function toSkills(lines) {
  const groups = [];
  for (const line of lines) {
    const m = /^([^:]{2,40}):\s*(.+)$/.exec(line.replace(BULLET, ''));
    if (m) groups.push({ label: m[1], text: m[2] });
    else if (groups.length) groups[groups.length - 1].text += ` ${line}`;
    else groups.push({ label: '', text: line.replace(BULLET, '') });
  }
  return groups.map(g => ({ label: g.label, items: g.text.split(/,\s*(?![^()]*\))/).map(s => s.trim()).filter(Boolean) }));
}

function toEducation(lines) {
  const out = [];
  let cur = [];
  for (const line of lines) {
    cur.push(line.replace(BULLET, ''));
    if (DATES.test(line)) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

function parseSections(text) {
  const found = { summary: [], experience: [], projects: [], skills: [], education: [] };
  const extra = [];
  let into = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const hit = HEADINGS.find(([, re]) => re.test(line.replace(/:$/, '')));
    if (hit?.[0] === 'extra') { extra.push({ heading: line, lines: into = [] }); continue; }
    if (hit) { into = found[hit[0]]; continue; }
    if (into) into.push(line);
  }
  const experience = entries(found.experience).map(toJob);
  if (!experience.length || !experience.every(e => e.role && e.bullets.length)) return null;
  return {
    summary: found.summary.join(' '), experience,
    projects: entries(found.projects).map(({ head, bullets }) => {
      const bits = head.flatMap(parts);
      return { name: bits[0] || '', description: bits.slice(1).join(' | '), bullets };
    }),
    skills: toSkills(found.skills), education: toEducation(found.education), extra
  };
}

module.exports = { parseSections };
