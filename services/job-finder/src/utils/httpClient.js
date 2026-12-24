const axios = require('axios');
const pRetry = require('p-retry');
const pLimit = require('p-limit');
const { URL } = require('url');
const logger = require('./logger');

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRIES = 3;
const PER_HOST_CONCURRENCY = 2;

const hostLimiters = new Map();

function limiterFor(url) {
  let host;
  try { host = new URL(url).host; } catch { host = 'unknown'; }
  if (!hostLimiters.has(host)) hostLimiters.set(host, pLimit(PER_HOST_CONCURRENCY));
  return hostLimiters.get(host);
}

/**
 * HTTP request with timeout, retry w/ exponential backoff, per-host concurrency cap.
 * @param {object} opts axios config
 * @param {object} [meta] { retries, timeout }
 */
async function request(opts, meta = {}) {
  const { retries = DEFAULT_RETRIES, timeout = DEFAULT_TIMEOUT_MS } = meta;
  const url = opts.url || opts.baseURL || '';
  const limit = limiterFor(url);

  return limit(() =>
    pRetry(async () => {
      try {
        return await axios({ timeout, ...opts });
      } catch (err) {
        const status = err.response?.status;
        // Don't retry on 4xx client errors (except 408/429).
        if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
          throw new pRetry.AbortError(err);
        }
        throw err;
      }
    }, {
      retries,
      minTimeout: 500,
      factor: 2,
      onFailedAttempt: (err) => {
        logger.warn({
          url, attempt: err.attemptNumber, left: err.retriesLeft, msg: err.message
        }, 'http retry');
      }
    })
  );
}

function get(url, config = {}, meta) {
  return request({ method: 'GET', url, ...config }, meta);
}
function post(url, data, config = {}, meta) {
  return request({ method: 'POST', url, data, ...config }, meta);
}

module.exports = { request, get, post };
