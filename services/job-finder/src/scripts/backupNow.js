// npm run db:backup
require('dotenv').config({ quiet: true });
const db = require('../db');
const backup = require('../services/backup');

db.connectOnly();
backup.create().then(b => console.log(`Saved ${b.file} in ${backup.status().folder}`), () => { process.exitCode = 1; }).finally(() => db.close());
