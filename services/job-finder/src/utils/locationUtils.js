/**
 * Heuristic location → ISO-ish country code.
 * Shared across all sources so country filters work uniformly regardless of
 * where the job came from (Arbeitnow, LinkedIn, CompanyPortals, etc.).
 *
 * Returns '' when we can't confidently infer — caller should treat '' as unknown,
 * not as any specific country.
 */
function inferCountry(location = '') {
  const l = (location || '').toLowerCase();
  if (!l) return '';

  if (/\bindia\b|bangalore|bengaluru|mumbai|delhi|hyderabad|pune|chennai|gurgaon|gurugram|noida|kolkata|ahmedabad|jaipur/.test(l)) return 'IN';
  if (/\b(united\s*states|usa|u\.s\.|u\.s\.a\.|san\s*francisco|new\s*york|nyc|seattle|austin|boston|chicago|los\s*angeles|denver|atlanta)\b/.test(l)) return 'US';
  if (/\b(united\s*kingdom|uk|london|manchester|edinburgh|dublin\b)\b/.test(l)) return 'UK';
  if (/\b(germany|berlin|munich|hamburg|frankfurt|cologne|stuttgart)\b/.test(l)) return 'DE';
  if (/\b(canada|toronto|vancouver|montreal)\b/.test(l)) return 'CA';
  if (/\b(france|paris|lyon|marseille)\b/.test(l)) return 'FR';
  if (/\b(netherlands|amsterdam|rotterdam|utrecht)\b/.test(l)) return 'NL';
  if (/\b(australia|sydney|melbourne|brisbane)\b/.test(l)) return 'AU';
  if (/\b(singapore)\b/.test(l)) return 'SG';
  return '';
}

/**
 * Does this location look India-friendly? True when:
 *  - It maps to IN, OR
 *  - It's a generic remote listing (caller should combine with the remote flag)
 */
function isIndiaFriendlyLocation(location = '') {
  const l = (location || '').toLowerCase();
  if (inferCountry(l) === 'IN') return true;
  // Catch "Remote - India", "APAC remote", "Global" etc.
  if (/\b(india|apac|asia[-\s]pacific|global|worldwide|anywhere)\b/.test(l)) return true;
  return false;
}

module.exports = { inferCountry, isIndiaFriendlyLocation };
