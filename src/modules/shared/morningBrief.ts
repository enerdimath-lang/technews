import { CATEGORIES, CATEGORY_KEYS } from "@/modules/shared/constants";
import { TARGET_SOURCE } from "@/integrations/target-startups";
import { formatDay, istDay, istDayStart } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { log } from "@/modules/shared/logger";
import { sendTelegram, sendWebhook } from "@/integrations/notify";
import { claimRun, finishRun } from "@/modules/shared/runLock";
import { truncate } from "@/modules/shared/text";
import { promptsFor } from "@/modules/growth/prompts";
import { followUpCutoff } from "@/modules/opportunities/followup";

const appUrl = () => process.env.APP_URL?.trim().replace(/\/+$/, "") || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");

/** Today's push: the five best new opportunities, five news lines and one speaking prompt. */
export async function buildMorningBrief(today = istDay()) {
  const [jobs, news, due] = await Promise.all([
    db().opportunity.findMany({ where: { status: "NEW", source: { not: TARGET_SOURCE } }, orderBy: [{ matchScore: "desc" }, { postedAt: "desc" }], take: 5, select: { title: true, company: true, location: true, matchScore: true, url: true } }),
    db().newsItem.findMany({ where: { isRead: false }, orderBy: { publishedAt: "desc" }, take: 40, select: { id: true, plainTitle: true, category: true } }),
    db().opportunity.findMany({ where: { status: "APPLIED", appliedAt: { lte: followUpCutoff() } }, orderBy: { appliedAt: "asc" }, take: 5, select: { title: true, company: true } }),
  ]);
  // One story per topic first, so the five lines cover more than one subject.
  const leads = CATEGORY_KEYS.flatMap((c) => news.find((n) => n.category === c) ?? []);
  const stories = [...leads, ...news.filter((n) => !leads.includes(n))].slice(0, 5);
  const prompt = promptsFor(today).spoken;

  const lines = [
    `Morning brief, ${formatDay(today)}`,
    "",
    "TOP 5 OPPORTUNITIES",
    ...(jobs.length ? jobs.map((j, i) => `${i + 1}. ${j.matchScore}% ${truncate(j.title, 80)} at ${truncate(j.company, 40)} (${truncate(j.location, 30)})${j.url ? `\n${j.url}` : ""}`) : ["No new opportunities yet. Open the hub and press Refresh now."]),
    "",
    "TECH IN 5 LINES",
    ...(stories.length ? stories.map((n) => `- ${CATEGORIES[n.category].label}: ${truncate(n.plainTitle, 130)}`) : ["No unread stories."]),
    "",
    "SAY IT OUT LOUD (2 minutes)",
    prompt.question,
    ...(due.length ? ["", `FOLLOW UP TODAY (${due.length})`, ...due.map((d) => `- ${truncate(d.title, 70)} at ${truncate(d.company, 40)}`)] : []),
    ...(appUrl() ? ["", appUrl()] : []),
  ];
  return { subject: `Morning brief, ${formatDay(today)}`, text: lines.join("\n"), counts: { opportunities: jobs.length, stories: stories.length, followUps: due.length } };
}

/**
 * Sends the brief at most once per India calendar day. A retried cron call, or the
 * local worker and Vercel Cron both firing, would otherwise message you twice.
 * Pass force to send again on purpose.
 */
export async function sendMorningBrief(force = false) {
  const today = istDay();
  const brief = await buildMorningBrief(today);
  const run = await claimRun("BRIEF", force ? undefined : istDayStart(today));
  if (!run) {
    log.info("brief.skipped_already_sent", { day: today });
    return { telegram: "skipped" as const, webhook: "skipped" as const, alreadySent: true, ...brief };
  }
  const [telegram, webhook] = await Promise.all([sendTelegram(brief.text), sendWebhook(brief.subject, brief.text)]);
  const failed = telegram === "failed" || webhook === "failed";
  const sent = telegram === "sent" || webhook === "sent";
  // PARTIAL (nothing configured, or one channel failed) does not block another try today.
  await finishRun(run.id, { status: sent && !failed ? "SUCCESS" : failed && !sent ? "FAILED" : "PARTIAL", itemsFetched: brief.counts.opportunities + brief.counts.stories, itemsSaved: Number(telegram === "sent") + Number(webhook === "sent"), errorMessage: failed ? `telegram=${telegram}, webhook=${webhook}` : null });
  log.info("brief.finished", { telegram, webhook, ...brief.counts });
  return { telegram, webhook, alreadySent: false, ...brief };
}
