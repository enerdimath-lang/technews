/**
 * Access rules for the whole app.
 *
 * The app holds a resume, contact details and a mail queue, so by default it
 * listens on this computer only. To reach it from elsewhere set HOST and
 * APP_PASSWORD (and put HTTPS in front: Basic auth is readable on plain HTTP).
 */
const { createHash, timingSafeEqual } = require('node:crypto');

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const WEBHOOK = '/api/outbound/webhooks/kumomta'; // checks its own shared secret

const isLoopback = host => LOOPBACK.has(String(host).toLowerCase());
const hostnameOf = url => { try { return new URL(url).hostname.toLowerCase(); } catch { return null; } };
const digest = s => createHash('sha256').update(s).digest();

function securityHeaders(_req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  });
  next();
}

/** Stops other websites, open in the same browser, from calling the API. */
function sameSiteOnly(password) {
  const extra = String(process.env.ALLOWED_HOSTS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  const known = h => isLoopback(h) || extra.includes(h);
  return (req, res, next) => {
    const host = hostnameOf(`http://${req.headers.host}`);
    // Without a password the Host name is the only defence against DNS rebinding.
    if (!password && !known(host)) return res.status(403).json({ success: false, error: 'Unknown host name. Add it to ALLOWED_HOSTS.' });
    const { origin } = req.headers;
    if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const from = hostnameOf(origin);
      if (!from || (from !== host && !known(from))) return res.status(403).json({ success: false, error: 'Requests from other websites are not allowed' });
    }
    next();
  };
}

/** One shared password, any user name. Off when APP_PASSWORD is empty. */
function requirePassword(password) {
  if (!password) return (_req, _res, next) => next();
  const want = digest(password);
  return (req, res, next) => {
    if (req.path === '/health' || (req.method === 'POST' && req.path === WEBHOOK)) return next();
    const [scheme, value = ''] = String(req.headers.authorization || '').split(' ');
    const pair = Buffer.from(value, 'base64').toString('utf8');
    const given = pair.slice(pair.indexOf(':') + 1);
    if (/^basic$/i.test(scheme) && timingSafeEqual(want, digest(given))) return next();
    res.set('WWW-Authenticate', 'Basic realm="Job Aggregator", charset="UTF-8"');
    res.status(401).json({ success: false, error: 'Password required' });
  };
}

module.exports = { securityHeaders, sameSiteOnly, requirePassword, isLoopback };
