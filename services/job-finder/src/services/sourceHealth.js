/**
 * Remembers how each job source did. Sources handle their own errors and return
 * whatever they got, so they report problems through problem() on the side.
 */
const { AsyncLocalStorage } = require('node:async_hooks');
const db = require('../db');

const current = new AsyncLocalStorage();

/** Use in a source instead of console.error. */
function problem(...args) {
  console.error(...args);
  current.getStore()?.push(args.join(' ').replace(/^\[[^\]]+\]\s*/, ''));
}

/** Runs one source: { jobs, error }, error being the first problem it met. */
async function watch(fetchJobs) {
  const problems = [];
  try {
    const jobs = await current.run(problems, fetchJobs);
    return { jobs, error: problems.length ? `${problems[0]}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''}` : null };
  } catch (err) { return { jobs: [], error: err.message }; }
}

async function save(at, sources) {
  for (const s of sources) {
    await db.query('INSERT INTO source_runs (run_at, source, jobs, ms, error) VALUES ($1,$2,$3,$4,$5)', [at, s.name, s.count, s.ms, s.error?.slice(0, 300) ?? null]);
  }
  await db.query("DELETE FROM source_runs WHERE run_at < NOW() - INTERVAL '90 days'");
}

const stateOf = r => !r ? 'unchecked' : r.jobs ? (r.error ? 'partial' : 'ok') : r.error ? 'failing' : 'empty';

async function report(names) {
  const { rows } = await db.query(`SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY source ORDER BY run_at DESC) AS n FROM source_runs) t WHERE n <= 10 ORDER BY source, n`);
  const { rows: good } = await db.query('SELECT source, max(run_at) AS at FROM source_runs WHERE jobs > 0 GROUP BY source');
  return names.map(name => {
    const runs = rows.filter(r => r.source === name), last = runs[0];
    return { name, state: stateOf(last), lastRun: last?.run_at ?? null, jobs: last?.jobs ?? null, ms: last?.ms ?? null, error: last?.error ?? null,
      lastWorked: good.find(g => g.source === name)?.at ?? null, recent: runs.map(r => r.jobs).reverse() };
  });
}

module.exports = { problem, watch, save, report };
