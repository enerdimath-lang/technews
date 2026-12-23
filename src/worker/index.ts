import "dotenv/config";
import cron from "node-cron";
import { db } from "@/lib/db";
import { runDailySync } from "@/lib/sync";

/** For running on your own machine or a VPS. On Vercel, vercel.json does this job. */
async function sync() {
  console.log(`[${new Date().toISOString()}] Sync started`);
  for (const run of await runDailySync()) {
    console.log(`  ${run.jobType}: ${run.status}, ${run.itemsFetched} fetched, ${run.itemsSaved} saved${run.errorMessage ? ` (${run.errorMessage})` : ""}`);
  }
}

if (process.argv.includes("--once")) {
  await sync();
  await db().$disconnect();
} else {
  cron.schedule("30 7 * * *", () => sync().catch(console.error), { timezone: "Asia/Kolkata", noOverlap: true });
  console.log("Worker ready. Syncing every day at 7:30 AM IST.");
}
