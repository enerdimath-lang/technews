import { db } from "@/modules/shared/db";
import { DEFAULT_RESUME_SUMMARY } from "@/modules/shared/profile";

/** Everything you typed or decided: tracked opportunities, the scorecard, debriefs, wins, practice, roadmap and settings. */
export async function collectExport(includeUntouched = false) {
  const [opportunities, accountability, debriefs, wins, practice, roadmap, notes, profile, projectLinks, linkedin] = await Promise.all([
    // Untouched listings can be fetched again, so by default only the ones you acted on are exported.
    db().opportunity.findMany({ where: includeUntouched ? {} : { status: { not: "NEW" } }, orderBy: { createdAt: "desc" } }),
    db().dailyLog.findMany({ orderBy: { day: "desc" } }),
    db().debrief.findMany({ orderBy: { callDay: "desc" } }),
    db().win.findMany({ orderBy: { day: "desc" } }),
    db().practiceSession.findMany({ orderBy: { createdAt: "desc" } }),
    db().learningItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    db().briefingNote.findMany({ orderBy: { createdAt: "desc" } }),
    db().profile.findUnique({ where: { id: "me" } }),
    db().projectLink.findMany(),
    db().linkedInConnection.findMany({ orderBy: { createdAt: "desc" } }),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    opportunities, linkedin, accountability, debriefs, wins, practice, roadmap, notes,
    profile: { resumeSummary: profile?.resumeSummary ?? DEFAULT_RESUME_SUMMARY },
    projectLinks,
  };
}

export type ExportData = Awaited<ReturnType<typeof collectExport>>;
export const CSV_TABLES = ["opportunities", "linkedin", "accountability", "debriefs", "wins", "practice", "roadmap", "notes"] as const;
export type CsvTable = (typeof CSV_TABLES)[number];

function cell(value: unknown): string {
  let text = value == null ? "" : value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join("; ") : String(value);
  // Listing text comes from the internet. A leading = + - or @ would run as a formula in Excel or Sheets.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** RFC 4180 CSV with a header row. Starts with a byte-order mark so Excel reads it as UTF-8. */
export function toCsv(rows: Record<string, unknown>[]) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return `\uFEFF${[columns.join(","), ...rows.map((row) => columns.map((c) => cell(row[c])).join(","))].join("\r\n")}\r\n`;
}
