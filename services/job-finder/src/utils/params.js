/** Request-parameter helpers: bad input becomes a default or a 400, never NaN in SQL. */

const PG_INT_MAX = 2147483647;

/** Integer within [min, max], or `def` when the value is not a number. */
function toInt(value, def, min = 0, max = PG_INT_MAX) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def;
}

/** A database id, or null when the value is not one. */
function toId(value) {
  return /^\d{1,10}$/.test(String(value)) && Number(value) >= 1 && Number(value) <= PG_INT_MAX ? Number(value) : null;
}

/** router.param() handler: rejects bad ids before any route code runs. */
function idParam(req, res, next, value, name) {
  if (toId(value) === null) return res.status(400).json({ success: false, error: `${name} must be a positive whole number` });
  next();
}

module.exports = { toInt, toId, idParam };
