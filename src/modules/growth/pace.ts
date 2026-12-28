/**
 * Study pace and plan length. Kept apart from curriculum.ts on purpose: client components
 * import this small file, so the browser does not download the whole curriculum and its notes.
 */
export const PLAN_WEEKS = 16;

export const PACES = {
  WORKDAY: { label: "Working Day", perDay: "1 hr/day", studyMinutes: 60, blocks: [{ label: "Study or build", minutes: 60, href: null }] },
  FULL_TIME: {
    label: "Full-Time Focus", perDay: "4 hrs/day", studyMinutes: 150,
    blocks: [
      { label: "Voice mentor", minutes: 30, href: "/growth" },
      { label: "Study and build", minutes: 150, href: null },
      { label: "Job outreach", minutes: 60, href: "/opportunities" },
    ],
  },
} as const;
export type PaceKey = keyof typeof PACES;
export const PACE_KEYS = Object.keys(PACES) as [PaceKey, ...PaceKey[]];
/** One rest day a week. */
export const STUDY_DAYS_PER_WEEK = 6;

/** Whole weeks needed for this many hours of study at a pace. */
export const weeksFor = (hours: number, pace: PaceKey) => Math.ceil((hours * 60) / (PACES[pace].studyMinutes * STUDY_DAYS_PER_WEEK));
/** Study days needed for this many hours at a pace. */
export const daysFor = (hours: number, pace: PaceKey) => Math.max(1, Math.ceil((hours * 60) / PACES[pace].studyMinutes));

/** Which week of the plan a day falls in: 1 on the start day, and it keeps counting past the last week. */
export function planWeek(startDay: string, today: string) {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${startDay}T00:00:00Z`)) / 86_400_000);
  return Math.max(1, Math.floor(days / 7) + 1);
}

/** `detail` is the track's name for a module, and the long explanation for a principle. */
