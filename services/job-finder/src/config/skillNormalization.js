module.exports = {
  rules: [
    { pattern: /\b(?:simple\s+mail\s+transfer\s+protocol|smtp)\b/i, canonical: 'smtp' },
    { pattern: /\b(?:aws\s+ses|amazon\s+ses)\b/i, canonical: 'aws ses' },
    { pattern: /\bkumo\s*mta\b/i, canonical: 'kumomta' },
    { pattern: /\bpower\s*mta\b/i, canonical: 'powermta' },
    { pattern: /\bnode(?:\.js|js)\b/i, canonical: 'node.js' },
    { pattern: /\bpostgres(?:ql)?\b/i, canonical: 'postgresql' },
    { pattern: /\bdomainkeys?\s+identified\s+mail\b/i, canonical: 'dkim' },
    { pattern: /\bsender\s+policy\s+framework\b/i, canonical: 'spf' },
    { pattern: /\bdomain(?:[ -]?based)?\s+message\s+authentication\b/i, canonical: 'dmarc' }
  ]
};
