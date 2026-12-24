/** Clean, single-column PDF and Word files from a tailored resume. */
const { Document, Packer, Paragraph, TextRun, TabStopType, BorderStyle, AlignmentType, LevelFormat, HeadingLevel } = require('docx');

/** One neutral shape for both formats. Old saved versions have no skill groups. */
function layout(tr) {
  const groups = tr.skills?.groups?.length ? tr.skills.groups
    : [{ label: '', items: [...(tr.skills?.emphasised || []), ...(tr.skills?.other || [])] }];
  const h = tr.header || {};
  const education = tr.educationLines?.length ? tr.educationLines
    : (tr.education || []).map(e => [e.degree || '', [e.school || e.institution, e.year || e.dates].filter(Boolean).join(' | ')].filter(Boolean));
  return {
    name: h.name || '', contact: [h.email, h.phone, h.location, ...(h.links || []).map(l => l.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))].filter(Boolean),
    summary: tr.summary || '', groups: groups.filter(g => g.items.length),
    experience: (tr.experience || []).map(e => ({ title: e.role, sub: e.company, right: e.dates, bullets: e.bullets.map(b => b.text) })),
    projects: (tr.projects || []).map(p => ({ title: p.name, sub: p.description, right: '', bullets: p.bullets.map(b => b.text) })),
    education, extra: tr.extra || []
  };
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function renderPrintHtml(tr) {
  const r = layout(tr);
  const section = (title, body) => body ? `<h2>${title}</h2>${body}` : '';
  const items = list => list.map(e => `<div class="entry"><div class="row"><span><b>${esc(e.title)}</b>${e.sub ? `, ${esc(e.sub)}` : ''}</span><span>${esc(e.right)}</span></div>
    ${e.bullets.length ? `<ul>${e.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(r.name)} resume</title><style>
    @page { size: A4; margin: 14mm 16mm; }
    body { font: 10.2pt/1.38 Calibri, Carlito, Arial, sans-serif; color: #1a1a1a; margin: 0; }
    h1 { font-size: 20pt; margin: 0 0 2pt; } p { margin: 0; }
    h2 { font-size: 11pt; margin: 10pt 0 4pt; padding-bottom: 1.5pt; border-bottom: .75pt solid #888; break-after: avoid; }
    .row { display: flex; justify-content: space-between; gap: 12pt; break-after: avoid; } .row span:last-child { white-space: nowrap; }
    .entry { margin-bottom: 6pt; } ul { margin: 1.5pt 0 0; padding-left: 14pt; } li { margin-bottom: 1pt; break-inside: avoid; }
  </style></head><body><h1>${esc(r.name)}</h1><p>${r.contact.map(esc).join(' &nbsp;|&nbsp; ')}</p>
  ${section('Summary', r.summary && `<p>${esc(r.summary)}</p>`)}
  ${section('Skills', r.groups.map(g => `<p>${g.label ? `<b>${esc(g.label)}:</b> ` : ''}${g.items.map(esc).join(', ')}</p>`).join(''))}
  ${section('Experience', items(r.experience))}${section('Projects', items(r.projects))}
  ${section('Education', r.education.map(l => `<div class="entry">${l.map((x, i) => `<p>${i ? esc(x) : `<b>${esc(x)}</b>`}</p>`).join('')}</div>`).join(''))}
  ${r.extra.map(x => section(esc(x.heading), x.lines.map(l => `<p>${esc(l)}</p>`).join(''))).join('')}</body></html>`;
}

async function toPdf(tr) {
  const { launchHeadless } = require('../auto-apply/browser');
  const browser = await launchHeadless();
  try {
    const page = await (await browser.newContext({ javaScriptEnabled: false, offline: true })).newPage();
    await page.setContent(renderPrintHtml(tr));
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
  } finally { browser.close().catch(() => {}); } // can take 10 seconds; the file is ready before that
}

function toDocx(tr) {
  const r = layout(tr);
  const text = (t, o = {}) => new TextRun({ text: t, ...o });
  const para = (children, o = {}) => new Paragraph({ children, ...o });
  const heading = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [text(t)], keepNext: true, spacing: { before: 200, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '888888', space: 1 } } });
  const items = list => list.flatMap(e => [
    para([text(e.title, { bold: true }), ...(e.sub ? [text(`, ${e.sub}`)] : []), ...(e.right ? [text(`\t${e.right}`)] : [])],
      { keepNext: e.bullets.length > 0, spacing: { before: 80 }, tabStops: [{ type: TabStopType.RIGHT, position: 10092 }] }),
    ...e.bullets.map(b => para([text(b)], { numbering: { reference: 'dots', level: 0 } }))]);
  const section = (title, body) => body.length ? [heading(title), ...body] : [];
  const doc = new Document({
    title: `${r.name} resume`, creator: r.name,
    styles: {
      default: { document: { run: { font: 'Calibri', size: 21 } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 40, bold: true } },
        { id: 'Heading2', name: 'heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 23, bold: true } }]
    },
    numbering: { config: [{ reference: 'dots', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 300, hanging: 220 } } } }] }] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 800, bottom: 800, left: 907, right: 907 } } },
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [text(r.name)] }), para([text(r.contact.join('  |  '))]),
        ...section('Summary', r.summary ? [para([text(r.summary)])] : []),
        ...section('Skills', r.groups.map(g => para([...(g.label ? [text(`${g.label}: `, { bold: true })] : []), text(g.items.join(', '))]))),
        ...section('Experience', items(r.experience)), ...section('Projects', items(r.projects)),
        ...section('Education', r.education.flatMap(l => l.map((x, i) => para([text(x, { bold: !i })], { spacing: { before: i ? 0 : 60 } })))),
        ...r.extra.flatMap(x => section(x.heading, x.lines.map(l => para([text(l)]))))
      ]
    }]
  });
  return Packer.toBuffer(doc);
}

module.exports = { layout, renderPrintHtml, toPdf, toDocx };
