import { SEND_GAP_MINUTES, SEND_GRACE_MINUTES, SEND_WINDOW, type RegionKey } from "@/modules/outreach/constants";

const MINUTE = 60_000;
const DAY = 86_400_000;

/** The clock each region's morning is measured on. GLOBAL uses New York: the overlap offered in the pitch is US Eastern. */
export const REGION_TIMEZONE: Record<RegionKey, string> = { US: "America/New_York", UK: "Europe/London", EU: "Europe/Berlin", GLOBAL: "America/New_York" };
export const TIMEZONE_LABEL: Record<string, string> = { "America/New_York": "US Eastern", "Europe/London": "UK", "Europe/Berlin": "Central Europe" };

/** A timezone name the runtime knows, or the region's default. */
export function timezoneFor(region: RegionKey, given?: string | null) {
  if (given) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: given });
      return given;
    } catch {
      // An unknown name falls back to the region.
    }
  }
  return REGION_TIMEZONE[region];
}

const formatters = new Map<string, Intl.DateTimeFormat>();
const formatter = (timezone: string) => {
  let f = formatters.get(timezone);
  if (!f) formatters.set(timezone, (f = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" })));
  return f;
};

export type LocalTime = { year: number; month: number; day: number; /** Minutes after local midnight. */ minutes: number; /** 0 = Sunday. */ weekday: number };

/** The wall-clock time in `timezone` at `date`. */
export function localTime(date: Date, timezone: string): LocalTime {
  const parts = Object.fromEntries(formatter(timezone).formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday!),
  };
}

/** The moment a wall-clock time happens in `timezone`. Daylight saving is handled by asking the timezone what its offset is at that moment. */
export function zonedToUtc(year: number, month: number, day: number, minutes: number, timezone: string) {
  const wanted = Date.UTC(year, month - 1, day, 0, minutes);
  let guess = wanted;
  for (let i = 0; i < 3; i++) {
    const local = localTime(new Date(guess), timezone);
    guess += wanted - Date.UTC(local.year, local.month - 1, local.day, 0, local.minutes);
  }
  return new Date(guess);
}

const isBusinessDay = (weekday: number) => weekday >= 1 && weekday <= 5;

/** True while an email may go out: a weekday, 9:00 to 11:30 local, plus a short grace period for the sender's 15-minute poll. */
export function isInSendWindow(now: Date, timezone: string) {
  const local = localTime(now, timezone);
  return isBusinessDay(local.weekday) && local.minutes >= SEND_WINDOW.start && local.minutes < SEND_WINDOW.end + SEND_GRACE_MINUTES;
}

/** The first moment at or after `from` that falls inside a weekday 9:00 to 11:30 morning in `timezone`. */
export function nextSendSlot(from: Date, timezone: string): Date {
  let cursor = from;
  for (let i = 0; i < 10; i++) {
    const local = localTime(cursor, timezone);
    if (isBusinessDay(local.weekday)) {
      if (local.minutes >= SEND_WINDOW.start && local.minutes < SEND_WINDOW.end) return cursor;
      if (local.minutes < SEND_WINDOW.start) return zonedToUtc(local.year, local.month, local.day, SEND_WINDOW.start, timezone);
    }
    // Past today's window, or a weekend: try the start of the next calendar day.
    cursor = zonedToUtc(local.year, local.month, local.day + 1, 0, timezone);
  }
  return cursor;
}

/** A random whole number of milliseconds between two minute marks. `random` is injectable so tests are exact. */
const between = (min: number, max: number, random: () => number) => Math.round((min + (max - min) * random()) * MINUTE);

/**
 * Send times for a batch of approved first emails: each in its company's local morning,
 * 3 to 8 minutes after the one before it in the same timezone. `busyUntil` is the latest
 * time already taken in each timezone, so a second approval today queues behind the first.
 */
export function scheduleBatch<T extends { id: string; timezone: string }>(items: T[], now: Date, random: () => number = Math.random, busyUntil: Record<string, Date | undefined> = {}) {
  const cursors = new Map<string, number>();
  const times = new Map<string, Date>();
  for (const item of items) {
    const tz = item.timezone;
    const previous = cursors.get(tz) ?? Math.max(now.getTime(), busyUntil[tz]?.getTime() ?? 0);
    const wanted = previous + between(SEND_GAP_MINUTES[0], SEND_GAP_MINUTES[1], random);
    let slot = nextSendSlot(new Date(wanted), tz).getTime();
    // Rolled into a new morning: start a few minutes after nine, not on the dot.
    if (slot !== wanted) slot = nextSendSlot(new Date(slot + between(1, 12, random)), tz).getTime();
    cursors.set(tz, slot);
    times.set(item.id, new Date(slot));
  }
  return times;
}

/** When a follow-up goes out: `days` after the first email, moved into the next local morning if that lands outside one. */
export function followUpSlot(sentAt: Date, days: number, timezone: string, random: () => number = Math.random) {
  const wanted = sentAt.getTime() + days * DAY + between(0, 10, random);
  const slot = nextSendSlot(new Date(wanted), timezone).getTime();
  return slot === wanted ? new Date(slot) : nextSendSlot(new Date(slot + between(2, 45, random)), timezone);
}

/** "9:42 AM, Tue 5 Jan (US Eastern)" for the dashboard. */
export const formatLocalSend = (date: Date, timezone: string) =>
  `${new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit", weekday: "short", day: "numeric", month: "short" }).format(date)} (${TIMEZONE_LABEL[timezone] ?? timezone})`;
