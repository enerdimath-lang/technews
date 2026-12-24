import fs from 'node:fs';
import db from './db.ts';
import log from './lib/log.ts';
import router from './routes.ts';
import { seedLearningPlan } from './seed/learningPlan.ts';
import { startScheduler } from './jobs/emailScheduler.ts';
import { startInboxWatcher } from './jobs/inboxWatcher.ts';
import { kickWorker } from './services/autoEnricher.ts';

export { router };

export async function migrate(): Promise<void> {
  for (const file of ['003_outbound_os.sql', '004_career_os.sql']) {
    await db.query(fs.readFileSync(new URL(`../db/migrations/${file}`, import.meta.url), 'utf8'));
  }
  await seedLearningPlan();
}

export async function init(): Promise<void> {
  await migrate();
  startScheduler();
  startInboxWatcher();
  kickWorker(); // finish anything a restart interrupted
  log.info('[outbound] ready at /os/');
}
