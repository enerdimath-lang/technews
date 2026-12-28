import { dayStreak, istDay, istDayStart, shiftDay } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";
import { TARGET_SOURCE } from "@/integrations/target-startups";
import { weeklyScore } from "@/modules/growth/scoreboard";
import { followUpCutoff } from "@/modules/opportunities/followup";
import { getResumeSummary } from "@/modules/portfolio/data";
import { PROJECTS } from "@/modules/portfolio/projects";

const filled = (log: { priority: string; decision: string; promise: string }) => [log.priority, log.decision, log.promise].filter((l) => l.trim()).length;

/**
 * What the mentor knows before you say a word: today's real numbers from the
 * database, your saved resume summary and the three projects.
 */
export async function getMentorContext(today = istDay()) {
  const start = istDayStart(today);
  const due = { status: "APPLIED" as const, appliedAt: { lte: followUpCutoff() } };
  const [connectionsToday, unreadNews, readToday, appliedToday, week, followUpsDue, followUps, topNew, logs, resumeSummary] = await Promise.all([
    db().linkedInConnection.count({ where: { sentAt: { gte: start } } }),
    db().newsItem.count({ where: { isRead: false } }),
    db().newsItem.count({ where: { readAt: { gte: start } } }),
    db().opportunity.count({ where: { appliedAt: { gte: start } } }),
    weeklyScore(today),
    db().opportunity.count({ where: due }),
    db().opportunity.findMany({ where: due, orderBy: { appliedAt: "asc" }, take: 3, select: { title: true, company: true } }),
    db().opportunity.findMany({ where: { status: "NEW", source: { not: TARGET_SOURCE } }, orderBy: [{ matchScore: "desc" }, { postedAt: "desc" }], take: 3, select: { title: true, company: true, matchScore: true } }),
    db().dailyLog.findMany({ where: { day: { gte: shiftDay(today, -120) } }, orderBy: { day: "desc" } }),
    getResumeSummary(),
  ]);
  const mine = logs.find((log) => log.day === today);
  return {
    today,
    news: { unread: unreadNews, readToday },
    jobs: { appliedToday, linkedInRequestsToday: connectionsToday, appliedThisWeek: week.applied, pitchesThisWeek: week.pitches, callsThisWeek: week.calls, practiceDaysThisWeek: week.practiceDays, followUpsDue, followUps, topNew },
    accountability: { priority: mine?.priority ?? "", decision: mine?.decision ?? "", promise: mine?.promise ?? "", streak: dayStreak(logs.filter((log) => filled(log) === 3).map((log) => log.day), today) },
    resumeSummary,
    projects: PROJECTS.map((p) => ({ name: p.name, tagline: p.tagline, stack: p.stack, proof: p.proof, keyPoints: p.demoPoints })),
  };
}

export type MentorContext = Awaited<ReturnType<typeof getMentorContext>>;
