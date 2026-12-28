// npm run db:restore -- <backup file> <new database name>
// Always restores into a NEW database, so nothing existing is overwritten.
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Client } = require('pg');
const db = require('../db');
const { findTool, pgEnv, status } = require('../services/backup');

(async () => {
  const [name, target] = process.argv.slice(2);
  if (!name || !/^[a-z_][a-z0-9_]{0,62}$/.test(target || '')) throw new Error('Usage: npm run db:restore -- <backup file> <new_database_name>');
  const file = [name, path.join(status().folder, name)].find(f => fs.existsSync(f));
  if (!file) throw new Error(`No such backup: ${name}`);
  await db.connectOnly();
  const tool = await findTool('pg_restore');
  await db.close();
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try { await c.query(`CREATE DATABASE ${target}`); } finally { await c.end(); } // fails if it already exists
  execFileSync(tool, ['--no-owner', '--exit-on-error', '--no-password', `--dbname=${target}`, file], { env: pgEnv(target), stdio: 'inherit' });
  console.log(`Restored into "${target}". To use it, change the database name at the end of DATABASE_URL in .env.`);
})().catch(err => { console.error(err.message); process.exit(1); });
