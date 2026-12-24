/**
 * Form filler for the auto-apply strategies: matches text fields to the profile.
 * A field it cannot identify, or has no true value for, is left empty.
 */
const { yearsOfExperience } = require('../config/profile');

// First match wins. Fields about someone or something else come first, so
// "company name" or "reference email" never gets the applicant's details.
const RULES = [
  [/company|employer|organi[sz]ation|school|college|university|institut|referr|reference|manager|father|mother|spouse|emergency|user ?name|password|captcha|search/, () => ''],
  [/e ?mail/, p => p.email],
  [/phone|mobile|telephone|contact (?:number|no)/, p => p.phone],
  [/linked ?in/, p => p.linkedin_url],
  [/git ?hub/, p => p.github_url],
  [/portfolio|website/, p => p.portfolio_url],
  [/first ?name|given ?name/, p => p.full_name.split(' ')[0]],
  [/last ?name|sur ?name|family ?name/, p => p.full_name.split(' ').slice(1).join(' ')],
  [/\b(?:full|your|applicant|candidate)? ?name\b/, p => p.full_name],
  [/years? of (?:\w+ )?experience|total experience/, () => String(yearsOfExperience)],
  [/\b(?:location|city|address)\b/, p => p.location],
  [/cover ?letter|\babout (?:you|yourself)|summary|why .*hire/, p => p.summary]
];

/** The value for a field, given everything its markup says about it. */
function valueFor(hint, profile) {
  const text = hint.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-[\].]+/g, ' ').toLowerCase();
  const rule = RULES.find(([re]) => re.test(text));
  return (rule && rule[1](profile)) || '';
}

async function fillForm(page, profile) {
  const inputs = await page.$$('input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="url"], textarea');
  let filled = 0;
  for (const input of inputs) {
    try {
      const attrs = await Promise.all(['name', 'id', 'placeholder', 'aria-label'].map(a => input.getAttribute(a)));
      const label = await input.evaluate(el => [...(el.labels || [])].map(l => l.textContent).join(' '));
      const value = valueFor([label, ...attrs].filter(Boolean).join(' '), { ...profile, full_name: profile.full_name || '' });
      if (!value || (await input.inputValue())) continue; // never overwrite what is already there
      await input.click();
      await input.type(value, { delay: 30 + Math.random() * 50 });
      filled++;
    } catch { /* hidden or read-only field */ }
  }
  return filled;
}

module.exports = { fillForm, valueFor };
