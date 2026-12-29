type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = () => ORDER[(process.env.LOG_LEVEL as Level) ?? "info"] ?? ORDER.info;

/** Errors become plain fields, so a log line never holds a raw object that prints as "{}". */
function clean(fields: Fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, value instanceof Error ? { name: value.name, message: value.message, stack: value.stack?.split("\n").slice(0, 6).join("\n") } : value]),
  );
}

const SECRET_NAMES = ["ADMIN_PASSWORD", "SESSION_SECRET", "CRON_SECRET", "LLM_API_KEY", "TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_SECRET", "INGEST_TOKEN", "REDDIT_CLIENT_SECRET", "DATABASE_URL", "DIRECT_URL", "DB_PASSWORD", "BRIEF_WEBHOOK_URL", "JOB_FINDER_PASSWORD", "N8N_API_KEY", "GOOGLE_SHEET_SYNC_WEBHOOK_URL"];

/**
 * Replaces the value of every configured secret with "[redacted]". Error messages
 * from vendors and drivers sometimes repeat a key or a connection string, and
 * those messages are logged and shown on the Tech Radar page.
 */
export function redact(text: string) {
  let out = text;
  for (const name of SECRET_NAMES) {
    const value = process.env[name]?.trim();
    // Very short values would match ordinary words.
    if (value && value.length >= 6) out = out.replaceAll(value, "[redacted]");
  }
  return out;
}

function write(level: Level, event: string, fields: Fields = {}) {
  if (ORDER[level] < threshold()) return;
  const line = redact(JSON.stringify({ time: new Date().toISOString(), level, event, ...clean(fields) }));
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/**
 * Structured logs: one JSON object per line, which Vercel and most log tools can
 * filter by field. Name events as "area.what_happened", e.g. "sync.finished".
 * Never pass secrets, tokens or message bodies as fields.
 */
export const log = {
  debug: (event: string, fields?: Fields) => write("debug", event, fields),
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
