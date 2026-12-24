#!/usr/bin/env node
/**
 * Company Management CLI (Phase 5.5).
 *
 * Commands:
 *   add     "Name"                    Discover + verify + categorise + add
 *   verify  "Name"                    Probe declared ATS + careers URL
 *   update  "Name"                    Refresh ats/slug/careers/verified/remote
 *   disable "Name"                    disabled=true
 *   enable  "Name"                    disabled=false
 *   remove  "Name" [--force]          Delete (tombstoned for base entries)
 *   list    [--verified] [--disabled] [--category=x] [--priority=High]
 *   export  [--format=json|csv] [--verified] [--category=x] [--priority=y] [--out=file]
 *   import  <file.csv|file.json> [--dry-run]
 *
 * All mutations write to `data/companies-overlay.json`. The base config at
 * `src/config/companies.js` is never edited.
 *
 * Never overwrites without asking. Never guesses ATS slugs — probes via
 * `scripts/autoDetect.js`, falls back to uncategorized if the category
 * detector isn't confident.
 */

const fs        = require('fs');
const path      = require('path');
const readline  = require('readline');

const { autoDetect, validateCareersUrl, PROBES } = require('./autoDetect');
const {
  readOverlay, writeOverlay,
  effectiveCompanies, findByName, findDuplicates,
  insertOverlay, upsertOverlay, removeFromOverlay,
  OVERLAY_PATH, normName
} = require('./lib/companyStore');
const { detectCategory, resolveCategoryInput, CATEGORY_KEY_TO_DISPLAY, KNOWN_KEYS } = require('./lib/categoryDetector');

// ─────────────────────────────────────────────────────────────────────────────
// Terminal helpers
// ─────────────────────────────────────────────────────────────────────────────
const OK = 'OK';
const NO = '!!';
const WR = '**';

function ok(msg)   { console.log(`${OK} ${msg}`); }
function warn(msg) { console.log(`${WR} ${msg}`); }
function fail(msg, code = 1) { console.error(`${NO} ${msg}`); process.exit(code); }
function summary(title, rows) {
  console.log();
  console.log(title);
  console.log('─'.repeat(title.length));
  for (const [k, v] of rows) console.log(`  ${k.padEnd(14)} ${v}`);
  console.log();
}

async function confirm(prompt) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => {
    rl.question(`${prompt} [y/N] `, (ans) => {
      rl.close();
      resolve(/^y(es)?$/i.test((ans || '').trim()));
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Argument parsing (no external dep)
//
//   node company.js <cmd> <positional...> [--key=val] [--flag]
// ─────────────────────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const [, , cmd, ...rest] = argv;
  const positional = [];
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else {
        // boolean flag or --key value
        const key = a.slice(2);
        const next = rest[i + 1];
        if (next != null && !next.startsWith('--')) { flags[key] = next; i++; }
        else flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { cmd, positional, flags };
}

// ─────────────────────────────────────────────────────────────────────────────
// Common company-payload builder — enforces the same metadata contract as the
// base config. Missing fields → sensible defaults.
// ─────────────────────────────────────────────────────────────────────────────
function buildEntry(input) {
  const priority = input.priority || 'Medium';
  const tier = priority === 'High' ? 1 : priority === 'Medium' ? 2 : 3;
  return {
    name:           input.name,
    category:       input.category || '',
    website:        input.website || '',
    careers:        input.careers || '',
    ats:            input.ats || '',
    slug:           input.slug || '',
    country:        input.country || '',
    remoteFriendly: input.remoteFriendly !== false,
    priority,
    tier,
    verified:       !!input.verified,
    disabled:       input.disabled != null ? !!input.disabled : !(input.ats && input.slug)
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Commands
// ─────────────────────────────────────────────────────────────────────────────

async function cmdAdd(args) {
  const name = args.positional[0];
  if (!name) fail('usage: company add "<Name>" [--category=key] [--priority=High|Medium|Low] [--country=XX]');

  // 1. Duplicate check
  const dupsByName = findDuplicates({ name });
  if (dupsByName.length) {
    warn(`already exists in ${dupsByName[0].entry._origin || 'base'} — matched on ${dupsByName[0].on}`);
    summary('Duplicate — nothing added', [
      ['Company',   dupsByName[0].entry.name],
      ['Category',  dupsByName[0].entry.category || '(none)'],
      ['ATS',       dupsByName[0].entry.ats     || '(none)'],
      ['Verified',  dupsByName[0].entry.verified ? 'Yes' : 'No'],
      ['Disabled',  dupsByName[0].entry.disabled ? 'Yes' : 'No']
    ]);
    process.exit(0);
  }

  // 2. Discovery via autoDetect (probes public ATS APIs). Never guesses slugs.
  console.log(`Discovering "${name}"…`);
  const detected = await autoDetect(name);

  // 3. Optional careers URL cross-check when we have a slug
  let careersUrl = '';
  if (detected?.url) {
    const v = await validateCareersUrl(detected.url);
    if (v.ok) careersUrl = v.url;
  }

  // 4. Category — CLI flag first, then heuristic, else uncategorized
  const flagCat = resolveCategoryInput(args.flags.category);
  const detectedCat = detectCategory({ name, website: `https://${normName(name).replace(/\s+/g,'')}.com`, careers: careersUrl });
  const category = flagCat?.display || detectedCat.category || '';

  const entry = buildEntry({
    name,
    category,
    website:  args.flags.website || '',
    careers:  args.flags.careers || careersUrl,
    ats:      detected?.ats  || '',
    slug:     detected?.slug || '',
    country:  args.flags.country || '',
    priority: args.flags.priority || (detected ? 'High' : 'Medium'),
    verified: !!detected,     // if autoDetect confirmed live jobs we mark verified
    disabled: !detected       // no ATS discovered → keep disabled until user resolves
  });

  // 5. Second dedup pass on ats+slug (autoDetect may have found a slug used by another entry)
  if (entry.ats && entry.slug) {
    const conflict = findDuplicates({ name: '', ats: entry.ats, slug: entry.slug });
    if (conflict.length) {
      warn(`ATS ${entry.ats}/${entry.slug} already used by ${conflict[0].entry.name}`);
      summary('Duplicate ATS slug — nothing added', [
        ['Company', conflict[0].entry.name],
        ['ATS',     `${entry.ats}/${entry.slug}`]
      ]);
      process.exit(0);
    }
  }

  insertOverlay(entry);
  summary(`+ Company Added`, [
    ['Company',   entry.name],
    ['Category',  entry.category || '(uncategorized)'],
    ['ATS',       entry.ats ? `${entry.ats}/${entry.slug}` : '(none — needs manual review)'],
    ['Careers',   entry.careers || '(none)'],
    ['Priority',  entry.priority],
    ['Verified',  entry.verified ? 'Yes' : 'No'],
    ['Disabled',  entry.disabled ? 'Yes' : 'No'],
    ['Duplicates','None']
  ]);
}

async function cmdVerify(args) {
  const name = args.positional[0];
  if (!name) fail('usage: company verify "<Name>"');
  const c = findByName(name);
  if (!c) fail(`not found: "${name}"`);

  const patch = { verified: false };
  const rows = [['Company', c.name], ['Category', c.category || '(none)']];

  // Probe declared ATS
  if (c.ats && c.slug && PROBES[c.ats]) {
    try {
      const r = await PROBES[c.ats](c.slug);
      patch.verified = true;
      patch.disabled = false;
      rows.push(['ATS', `${c.ats}/${c.slug} ok (${r.count} jobs)`]);
    } catch (err) {
      rows.push(['ATS', `${c.ats}/${c.slug} FAILED (${err.response?.status || err.message})`]);
      patch.disabled = true;
    }
  } else {
    rows.push(['ATS', '(none declared — running autoDetect)']);
    const det = await autoDetect(c.name);
    if (det) {
      patch.ats  = det.ats;
      patch.slug = det.slug;
      patch.verified = true;
      patch.disabled = false;
      rows.push(['Detected', `${det.ats}/${det.slug} (${det.jobs} jobs)`]);
    } else {
      rows.push(['Detected', 'no public ATS']);
    }
  }

  // Careers URL cross-check
  if (c.careers) {
    const v = await validateCareersUrl(c.careers);
    rows.push(['Careers URL', v.ok ? 'ok' : `unreachable (${v.status || v.error})`]);
    if (v.ok && v.detectedAts && v.detectedAts !== (patch.ats || c.ats)) {
      warn(`mismatch: careers URL points at ${v.detectedAts}/${v.detectedSlug}, declared ${patch.ats || c.ats}/${c.slug}`);
    }
  }

  upsertOverlay(c.name, patch);
  summary('Verification', [...rows,
    ['Verified',  patch.verified ? 'Yes' : 'No'],
    ['Disabled',  patch.disabled ? 'Yes' : 'No']
  ]);
}

async function cmdUpdate(args) {
  const name = args.positional[0];
  if (!name) fail('usage: company update "<Name>"');
  const c = findByName(name);
  if (!c) fail(`not found: "${name}"`);

  // Re-detect ats/slug
  const det = await autoDetect(c.name);
  const patch = {};
  if (det) {
    if (det.ats  !== c.ats)  patch.ats  = det.ats;
    if (det.slug !== c.slug) patch.slug = det.slug;
    patch.verified = true;
    patch.disabled = false;
    if (det.url) patch.careers = det.url;
  }
  // Refresh careers URL validation if we already had one and autoDetect didn't set one
  if (!patch.careers && c.careers) {
    const v = await validateCareersUrl(c.careers);
    if (!v.ok) patch.disabled = true;
  }
  // Preserve custom metadata (notes, priority, tier, country) — only touch
  // the discovery-driven fields above.

  const before = { ats: c.ats, slug: c.slug, verified: c.verified, disabled: c.disabled, careers: c.careers };
  if (Object.keys(patch).length === 0) {
    summary('No changes', [['Company', c.name], ['ATS', `${c.ats}/${c.slug}`], ['Verified', c.verified ? 'Yes' : 'No']]);
    return;
  }
  upsertOverlay(c.name, patch);
  summary('Updated', [
    ['Company', c.name],
    ['Before',  `${before.ats}/${before.slug} verified=${before.verified}`],
    ['After',   `${patch.ats || before.ats}/${patch.slug || before.slug} verified=${patch.verified ?? before.verified}`],
    ['Careers', patch.careers || before.careers || '(none)']
  ]);
}

async function cmdSetDisabled(args, disabled) {
  const name = args.positional[0];
  if (!name) fail(`usage: company ${disabled ? 'disable' : 'enable'} "<Name>"`);
  const c = findByName(name);
  if (!c) fail(`not found: "${name}"`);
  if (!!c.disabled === !!disabled) {
    summary('No change', [['Company', c.name], ['Disabled', disabled ? 'Yes' : 'No']]);
    return;
  }
  upsertOverlay(c.name, { disabled: !!disabled });
  summary(disabled ? 'Disabled' : 'Enabled', [
    ['Company',  c.name],
    ['Disabled', disabled ? 'Yes' : 'No']
  ]);
}

async function cmdRemove(args) {
  const name = args.positional[0];
  if (!name) fail('usage: company remove "<Name>" [--force]');
  const c = findByName(name);
  if (!c) fail(`not found: "${name}"`);
  if (!args.flags.force) {
    const yes = await confirm(`Remove "${c.name}" (${c._origin || 'overlay'})?`);
    if (!yes) { console.log('cancelled'); return; }
  }
  const r = removeFromOverlay(c.name);
  if (r.removed === 'not-found') fail(`not found in overlay or base: "${c.name}"`);
  summary('Removed', [
    ['Company', c.name],
    ['Origin',  r.origin]
  ]);
}

function cmdList(args) {
  const wantVerified = 'verified' in args.flags;
  const wantDisabled = 'disabled' in args.flags;
  const cat = resolveCategoryInput(args.flags.category);
  const priority = args.flags.priority;

  let rows = effectiveCompanies();
  if (wantVerified) rows = rows.filter(c => c.verified);
  if (wantDisabled) rows = rows.filter(c => c.disabled);
  if (cat)          rows = rows.filter(c => c.category === cat.display);
  if (priority)     rows = rows.filter(c => (c.priority || '').toLowerCase() === String(priority).toLowerCase());

  if (rows.length === 0) { console.log('(no matches)'); return; }

  // Column widths
  const width = (arr, key) => Math.max(...arr.map(r => String(r[key] || '').length), key.length);
  const nameW = Math.min(30, width(rows, 'name'));
  const catW  = Math.min(28, width(rows, 'category'));
  const atsW  = Math.min(16, width(rows, 'ats'));
  const priW  = 8;

  const pad = (s, n) => String(s || '').slice(0, n).padEnd(n);
  console.log(`${pad('Name', nameW)}  ${pad('Category', catW)}  ${pad('ATS', atsW)}  ${pad('Prio', priW)}  V  D  Origin`);
  console.log(`${'-'.repeat(nameW)}  ${'-'.repeat(catW)}  ${'-'.repeat(atsW)}  ${'-'.repeat(priW)}  -  -  ------`);
  for (const c of rows) {
    console.log(
      `${pad(c.name, nameW)}  ${pad(c.category, catW)}  ${pad(c.ats ? `${c.ats}/${c.slug}` : '-', atsW)}  ${pad(c.priority, priW)}  ${c.verified ? 'Y' : '-'}  ${c.disabled ? 'Y' : '-'}  ${c._origin || 'base'}`
    );
  }
  console.log();
  console.log(`total: ${rows.length}`);
}

function toCsv(rows) {
  const cols = ['name','category','website','careers','ats','slug','country','remoteFriendly','priority','tier','verified','disabled'];
  const escape = (v) => {
    if (v == null) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.join(',')];
  for (const r of rows) lines.push(cols.map(c => escape(r[c])).join(','));
  return lines.join('\n') + '\n';
}

function fromCsv(text) {
  // Minimal CSV parser — handles quoted fields with embedded commas/newlines.
  const rows = [];
  let field = '', row = [], inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i+1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQ = false;
      else field += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (field !== '' || row.length) { row.push(field); rows.push(row); row = []; field = ''; }
        if (ch === '\r' && text[i+1] === '\n') i++;
      } else field += ch;
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }

  if (rows.length === 0) return [];
  const header = rows[0].map(h => h.trim());
  return rows.slice(1).filter(r => r.length && r.some(v => v !== '')).map(r => {
    const obj = {};
    header.forEach((h, i) => obj[h] = (r[i] || '').trim());
    return obj;
  });
}

function cmdExport(args) {
  const wantVerified = 'verified' in args.flags;
  const cat = resolveCategoryInput(args.flags.category);
  const priority = args.flags.priority;

  let rows = effectiveCompanies();
  if (wantVerified) rows = rows.filter(c => c.verified);
  if (cat)          rows = rows.filter(c => c.category === cat.display);
  if (priority)     rows = rows.filter(c => (c.priority || '').toLowerCase() === String(priority).toLowerCase());

  // Drop internal-only fields (_origin) from export
  rows = rows.map(({ _origin, ...rest }) => rest);

  const format = (args.flags.format || 'json').toLowerCase();
  const out = format === 'csv' ? toCsv(rows) : JSON.stringify(rows, null, 2) + '\n';

  if (args.flags.out) {
    fs.writeFileSync(args.flags.out, out);
    ok(`wrote ${rows.length} rows → ${args.flags.out}`);
  } else {
    process.stdout.write(out);
  }
}

async function cmdImport(args) {
  const file = args.positional[0];
  if (!file) fail('usage: company import <file.csv|file.json> [--dry-run]');
  if (!fs.existsSync(file)) fail(`file not found: ${file}`);

  const text = fs.readFileSync(file, 'utf8');
  let rows;
  if (file.toLowerCase().endsWith('.json')) {
    try { rows = JSON.parse(text); } catch (e) { fail(`invalid JSON: ${e.message}`); }
    if (!Array.isArray(rows)) fail('JSON must be an array of company objects');
  } else {
    rows = fromCsv(text);
  }

  const dryRun = !!args.flags['dry-run'];
  const report = { imported: 0, skippedDup: 0, skippedInvalid: 0, verifiedOnAdd: 0, failed: [] };

  for (const raw of rows) {
    const name = raw.name || raw.Company || raw.company;
    if (!name || String(name).trim() === '') { report.skippedInvalid++; continue; }

    const candidate = {
      name: String(name).trim(),
      website: raw.website || raw.Website || '',
      careers: raw.careers || raw.Careers || '',
      ats: (raw.ats || raw.ATS || '').toLowerCase(),
      slug: raw.slug || '',
      country: raw.country || raw.Country || '',
      remoteFriendly: raw.remoteFriendly !== undefined
        ? (raw.remoteFriendly === true || raw.remoteFriendly === 'true' || raw.remoteFriendly === '1')
        : true,
      priority: raw.priority || raw.Priority || '',
      category: raw.category || raw.Category || ''
    };

    // Dedup
    const dup = findDuplicates(candidate);
    if (dup.length) { report.skippedDup++; continue; }

    // Autofill missing ATS via detection
    if (!candidate.ats || !candidate.slug) {
      try {
        const det = await autoDetect(candidate.name);
        if (det) {
          candidate.ats = det.ats;
          candidate.slug = det.slug;
          if (!candidate.careers && det.url) candidate.careers = det.url;
          report.verifiedOnAdd++;
        }
      } catch (e) {
        // autoDetect failed — continue with unverified entry
      }
    }
    // Autofill category
    if (!candidate.category) {
      const detCat = detectCategory({ name: candidate.name, website: candidate.website, careers: candidate.careers });
      candidate.category = detCat.category || '';
    } else {
      const resolved = resolveCategoryInput(candidate.category);
      if (resolved) candidate.category = resolved.display;
    }

    const entry = buildEntry({
      ...candidate,
      verified: !!(candidate.ats && candidate.slug),  // implicit trust for import when ATS resolved
      disabled: !(candidate.ats && candidate.slug)
    });

    if (dryRun) { report.imported++; continue; }
    try {
      insertOverlay(entry);
      report.imported++;
    } catch (e) {
      report.failed.push({ name: candidate.name, error: e.message });
    }
  }

  summary(dryRun ? 'Import (dry run)' : 'Import complete', [
    ['File',            file],
    ['Total rows',      String(rows.length)],
    ['Imported',        String(report.imported)],
    ['Skipped (dup)',   String(report.skippedDup)],
    ['Skipped (invalid)', String(report.skippedInvalid)],
    ['Auto-detected ATS', String(report.verifiedOnAdd)],
    ['Failed',          String(report.failed.length)]
  ]);
  if (report.failed.length) console.log('failed:', report.failed);
}

function usage() {
  console.log([
    'usage: node scripts/company.js <command> [args] [flags]',
    '',
    'commands:',
    '  add     "<Name>"     [--category=key] [--priority=High|Medium|Low] [--country=XX] [--website=URL] [--careers=URL]',
    '  verify  "<Name>"',
    '  update  "<Name>"',
    '  disable "<Name>"',
    '  enable  "<Name>"',
    '  remove  "<Name>"     [--force]',
    '  list                 [--verified] [--disabled] [--category=key] [--priority=High]',
    '  export               [--format=json|csv] [--verified] [--category=key] [--priority=High] [--out=file]',
    '  import  <file>       [--dry-run]',
    '',
    `overlay file: ${OVERLAY_PATH}`,
    `category keys: ${KNOWN_KEYS.join(', ')} (uncategorized fallback)`
  ].join('\n'));
}

// ─────────────────────────────────────────────────────────────────────────────
// Dispatch
// ─────────────────────────────────────────────────────────────────────────────
(async () => {
  const args = parseArgs(process.argv);
  const cmd = (args.cmd || '').toLowerCase();

  try {
    switch (cmd) {
      case 'add':     return await cmdAdd(args);
      case 'verify':  return await cmdVerify(args);
      case 'update':  return await cmdUpdate(args);
      case 'disable': return await cmdSetDisabled(args, true);
      case 'enable':  return await cmdSetDisabled(args, false);
      case 'remove':  return await cmdRemove(args);
      case 'list':    return cmdList(args);
      case 'export':  return cmdExport(args);
      case 'import':  return await cmdImport(args);
      case 'help':
      case '--help':
      case '-h':
      case '':
      case undefined: return usage();
      default:
        fail(`unknown command: ${cmd}`);
    }
  } catch (err) {
    fail(`fatal: ${err.message}`);
  }
})();
