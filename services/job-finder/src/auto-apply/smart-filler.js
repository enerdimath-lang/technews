/**
 * Playwright-locator-based form auto-fill.
 *
 * Tries (in order) for each field:
 *   1. getByLabel       — accessible <label>
 *   2. getByPlaceholder — placeholder="…"
 *   3. getByRole        — role=textbox with accessible name
 *   4. input[name~=…]   — name-attribute fallback
 *
 * Logs every attempt. Does NOT click submit.
 */

// Each field maps to a set of label/placeholder/name patterns (case-insensitive).
const FIELD_PATTERNS = {
  full_name:       ['full name', 'your name', 'applicant name', 'candidate name', '^name$'],
  first_name:      ['first name', 'given name', 'preferred first name'],
  last_name:       ['last name', 'surname', 'family name'],
  email:           ['email address', 'e-mail', 'email'],
  phone:           ['phone number', 'mobile number', 'contact number', 'phone', 'mobile'],
  location:        ['current location', 'where are you based', 'city', 'location', '^address$'],
  linkedin:        ['linkedin url', 'linkedin profile', 'linkedin'],
  github:          ['github url', 'github profile', 'github'],
  portfolio:       ['portfolio url', 'portfolio', 'website', 'personal site', 'other website'],
  current_company: ['current employer', 'current company', 'employer', 'company name', 'present company'],
  years_of_exp:    ['total experience', 'years of experience', 'work experience', 'experience in years', 'years of professional experience', 'yoe'],
  cover_letter:    ['cover letter', 'why this role', 'why us', 'why are you interested', 'additional information', 'anything else', 'message']
};

function resolveValue(field, profile) {
  const v = {
    full_name:       profile.full_name,
    first_name:      (profile.full_name || '').split(' ')[0],
    last_name:       (profile.full_name || '').split(' ').slice(1).join(' '),
    email:           profile.email,
    phone:           profile.phone,
    location:        profile.location,
    linkedin:        profile.linkedin_url,
    github:          profile.github_url,
    portfolio:       profile.portfolio_url || profile.github_url,
    current_company: profile.current_company,
    years_of_exp:    profile.years_of_experience != null ? String(profile.years_of_experience) : '',
    cover_letter:    profile.summary
  }[field];
  return v ? String(v) : '';
}

async function isVisibleEditable(loc) {
  try {
    if ((await loc.count()) === 0) return false;
    const first = loc.first();
    return (await first.isVisible()) && (await first.isEditable());
  } catch {
    return false;
  }
}

// "name" and "address" alone would also hit "Company name" and "Email address",
// so they are anchored: the whole label must match, give or take a "*".
function toRegExp(pat) {
  const exact = pat.startsWith('^');
  const body = pat.replace(/[\^$]/g, '').replace(/\s+/g, '\\s*');
  return new RegExp(exact ? `^\\s*${body}\\s*(?:\\*|\\(required\\))?\\s*$` : body, 'i');
}

async function tryFill(page, patterns, value, log, fieldKey) {
  for (const pat of patterns) {
    const re = toRegExp(pat);

    // 1. getByLabel
    try {
      const loc = page.getByLabel(re);
      if (await isVisibleEditable(loc)) {
        await loc.first().fill(value);
        log.push({ field: fieldKey, strategy: 'getByLabel', pattern: pat, value, ok: true });
        return true;
      }
    } catch { /* next */ }

    // 2. getByPlaceholder
    try {
      const loc = page.getByPlaceholder(re);
      if (await isVisibleEditable(loc)) {
        await loc.first().fill(value);
        log.push({ field: fieldKey, strategy: 'getByPlaceholder', pattern: pat, value, ok: true });
        return true;
      }
    } catch { /* next */ }

    // 3. getByRole textbox
    try {
      const loc = page.getByRole('textbox', { name: re });
      if (await isVisibleEditable(loc)) {
        await loc.first().fill(value);
        log.push({ field: fieldKey, strategy: 'getByRole(textbox)', pattern: pat, value, ok: true });
        return true;
      }
    } catch { /* next */ }

    // 3b. getByRole combobox — Greenhouse location/education fields render as combobox;
    // fill() alone doesn't commit the value, so arrow-down + Enter picks the first option.
    try {
      const loc = page.getByRole('combobox', { name: re });
      if (await isVisibleEditable(loc)) {
        await loc.first().fill(value);
        await page.waitForTimeout(300);
        await loc.first().press('ArrowDown').catch(() => {});
        await loc.first().press('Enter').catch(() => {});
        log.push({ field: fieldKey, strategy: 'getByRole(combobox)', pattern: pat, value, ok: true });
        return true;
      }
    } catch { /* next */ }
  }

  // 4. input[name~=…] / textarea[name~=…] — try the field key + snake_cased patterns
  const snake = [fieldKey, ...patterns.filter(p => !p.startsWith('^')).map(p => p.toLowerCase().replace(/\s+/g, '_'))];
  for (const n of snake) {
    try {
      const loc = page.locator(
        `input[name="${n}" i], input[name*="${n}" i], textarea[name="${n}" i], textarea[name*="${n}" i]`
      );
      if (await isVisibleEditable(loc)) {
        await loc.first().fill(value);
        log.push({ field: fieldKey, strategy: `input[name~=${n}]`, value, ok: true });
        return true;
      }
    } catch { /* next */ }
  }

  log.push({ field: fieldKey, ok: false, reason: 'no matching locator' });
  return false;
}

/**
 * Best-effort select/checkbox/radio fill for known fields only.
 * Skips ambiguous controls — user will review.
 */
async function trySelect(page, patterns, value, log, fieldKey) {
  if (!value) return false;
  for (const pat of patterns) {
    const re = toRegExp(pat);
    try {
      const loc = page.getByLabel(re);
      if ((await loc.count()) > 0 && (await loc.first().isVisible())) {
        const tag = await loc.first().evaluate(el => el.tagName.toLowerCase()).catch(() => '');
        if (tag === 'select') {
          await loc.first().selectOption({ label: value }).catch(async () =>
            await loc.first().selectOption(value)
          );
          log.push({ field: fieldKey, strategy: 'select(label)', pattern: pat, value, ok: true });
          return true;
        }
      }
    } catch { /* next */ }
  }
  return false;
}

async function smartFill(page, profile) {
  const log = [];
  let filled = 0;

  for (const field of Object.keys(FIELD_PATTERNS)) {
    const value = resolveValue(field, profile);
    if (!value) { log.push({ field, ok: false, reason: 'no profile value' }); continue; }

    const patterns = FIELD_PATTERNS[field];
    const ok = (await tryFill(page, patterns, value, log, field))
            || (await trySelect(page, patterns, value, log, field));
    if (ok) filled++;
  }

  // Surface each log line to the console too
  for (const entry of log) {
    if (entry.ok) {
      console.log(`[AutoFill] ✓ ${entry.field} via ${entry.strategy}${entry.pattern ? ` ("${entry.pattern}")` : ''}`);
    } else {
      console.log(`[AutoFill] ✗ ${entry.field}: ${entry.reason}`);
    }
  }

  return { filled, log };
}

module.exports = { smartFill, FIELD_PATTERNS, toRegExp };
