import { istDay, istDayStart, shiftDay, weekOf } from "@/modules/shared/dates";
import { db } from "@/modules/shared/db";

export type WeeklyScore = { start: string; end: string; applied: number; pitches: number; calls: number; practiceDays: number };

/**
 * This week's output, Monday to Sunday in India time.
 * A freelance listing that was marked applied counts as a pitch; every other one counts as a job application.
 * Calls are the debriefs you logged, so the number only goes up when you reflect on a real conversation.
 */
export async function weeklyScore(today = istDay()): Promise<WeeklyScore> {
  const { start, end, days } = weekOf(today);
  const sent = { appliedAt: { gte: istDayStart(start), lt: istDayStart(shiftDay(end, 1)) } };
  const [applied, pitches, calls, practice] = await Promise.all([
    db().opportunity.count({ where: { ...sent, roleType: { not: "FREELANCE" } } }),
    db().opportunity.count({ where: { ...sent, roleType: "FREELANCE" } }),
    db().debrief.count({ where: { callDay: { in: days } } }),
    db().practiceSession.groupBy({ by: ["day"], where: { day: { in: days } } }),
  ]);
  return { start, end, applied, pitches, calls, practiceDays: practice.length };
}
