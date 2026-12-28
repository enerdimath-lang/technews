/**
 * Daily pg_dump backups. Restore one into a new database with
 *   npm run db:restore -- <file> <new database name>
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const db = require('../db');
const logger = require('../utils/logger');

const run = promisify(execFile);
const KEEP = 14;
const NAME = /^[\w-]+_\d{4}-\d{2}-\d{2}_\d{6}\.dump$/;
const dir = () => path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '../../data/backups'));

/** Finds a PostgreSQL program: PG_BIN, then the server's own version, then PATH. */
async function findTool(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  if (process.env.PG_BIN) return path.join(process.env.PG_BIN, exe);
  const root = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PostgreSQL');
  if (process.platform === 'win32' && fs.existsSync(root)) {
    const server = Math.floor(Number((await db.query('SHOW server_version_num')).rows[0].server_version_num) / 10000);
    // pg_dump must not be older than the server.
    const found = fs.readdirSync(root).map(v => ({ v: parseInt(v, 10), file: path.join(root, v, 'bin', exe) }))
      .filter(x => x.v >= server && fs.existsSync(x.file)).sort((a, b) => a.v - b.v)[0];
    if (found) return found.file;
  }
  return exe;
}

/** Connection settings as environment variables, so no password shows in the process list. */
function pgEnv(database) {
  const u = new URL(process.env.DATABASE_URL), d = decodeURIComponent;
  return {
    ...process.env, PGHOST: d(u.hostname), PGPORT: u.port || '5432', PGUSER: d(u.username), PGPASSWORD: d(u.password),
    PGDATABASE: database || d(u.pathname.slice(1)), ...(u.searchParams.get('sslmode') && { PGSSLMODE: u.searchParams.get('sslmode') })
  };
}

function list() {
  if (!fs.existsSync(dir())) return [];
  return fs.readdirSync(dir()).filter(f => NAME.test(f)).map(f => {
    const s = fs.statSync(path.join(dir(), f));
    return { file: f, bytes: s.size, at: s.mtime.toISOString() };
  }).sort((a, b) => b.at.localeCompare(a.at));
}

let running = null;
let lastError = null;

/** A new backup of the database as it is now, so one already under way is not enough. */
async function create() {
  while (running) await running.catch(() => {});
  running = dump().then(r => { lastError = null; return r; }, err => {
    lastError = err.code === 'ENOENT' ? 'pg_dump was not found. Set PG_BIN in .env to the PostgreSQL bin folder.' : (err.stderr || err.message).trim().split('\n')[0];
    logger.error({ err: lastError }, 'backup failed');
    throw new Error(lastError);
  }).finally(() => { running = null; });
  return running;
}

async function dump() {
  fs.mkdirSync(dir(), { recursive: true });
  const t = new Date(), p = n => String(n).padStart(2, '0');
  const stamp = `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
  const base = db.dbName().replace(/[^\w-]/g, '_');
  const file = path.join(dir(), `${base}_${stamp}.dump`), partial = `${file}.partial`;
  const options = { env: pgEnv(), timeout: 10 * 60_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 };
  try {
    await run(await findTool('pg_dump'), ['--format=custom', '--no-password', `--file=${partial}`], options);
    // A backup that cannot be read back is not a backup.
    const { stdout } = await run(await findTool('pg_restore'), ['--list', partial], options);
    if (!/TABLE DATA public applications/.test(stdout)) throw new Error('The backup file is missing the applications table');
    fs.renameSync(partial, file);
  } finally { fs.rmSync(partial, { force: true }); }
  const mine = list().filter(b => b.file.startsWith(`${base}_2`));
  for (const old of mine.slice(KEEP)) fs.rmSync(path.join(dir(), old.file), { force: true });
  logger.info({ file: path.basename(file) }, 'database backed up');
  return mine[0];
}

/** Backs up unless there is one from the last `hours`. Never throws. */
async function ensureRecent(hours = 20) {
  if (running) return running.then(() => {}, () => {});
  const base = db.dbName().replace(/[^\w-]/g, '_');
  const newest = list().find(b => b.file.startsWith(`${base}_2`));
  if (newest && Date.now() - Date.parse(newest.at) < hours * 3600_000) return;
  await create().catch(() => {});
}

const status = () => ({ folder: dir(), keep: KEEP, running: !!running, error: lastError, backups: list() });

module.exports = { create, ensureRecent, status, findTool, pgEnv };
