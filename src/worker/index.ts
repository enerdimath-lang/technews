import "dotenv/config";
import cron from "node-cron";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { sendMorningBrief } from "@/modules/shared/morningBrief";
import { runDailySync } from "@/modules/shared/sync";

/** For running on your own machine or a VPS. On Vercel, vercel.json does this job. */
async function sync() {
  log.info("worker.sync_started");
  for (const run of await runDailySync()) log.info("worker.sync_result", run);
}

async function brief(force = false) {
  const { telegram, webhook, text } = await sendMorningBrief(force);
  // With nothing configured, printing the brief still shows what would be sent.
  if (telegram === "skipped" && webhook === "skipped") console.log(`\n${text}\n`);
}

const once = process.argv.includes("--once");
const briefOnly = process.argv.includes("--brief");
if (once || briefOnly) {
  if (once) await sync();
  if (briefOnly) await brief(true);
  await db().$disconnect();
} else {
  // Jobs in flight are tracked so a deploy or Ctrl+C lets them finish instead of cutting a sync in half.
  const inFlight = new Set<Promise<void>>();
  const track = (name: string, job: () => Promise<void>) => () => {
    const running = job().catch((error) => log.error("worker.job_crashed", { job: name, error })).finally(() => inFlight.delete(running));
    inFlight.add(running);
  };
  const options = { timezone: "Asia/Kolkata", noOverlap: true };
  const tasks = [cron.schedule("30 7 * * *", track("sync", sync), options), cron.schedule("0 8 * * *", track("brief", () => brief()), options)];
  log.info("worker.ready", { sync: "07:30 IST", morningBrief: "08:00 IST" });

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info("worker.stopping", { signal, jobsInFlight: inFlight.size });
    for (const task of tasks) await task.stop();
    // A sync is limited to five minutes; after that the process leaves anyway.
    await Promise.race([Promise.allSettled([...inFlight]), new Promise((resolve) => setTimeout(resolve, 5 * 60_000).unref())]);
    await db().$disconnect().catch(() => undefined);
    log.info("worker.stopped");
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}
