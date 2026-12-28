/**
 * Where the database is. Two ways to say it:
 *
 * 1. Separate settings: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME. The password is
 *    used exactly as typed, so characters such as @ # / ? need no encoding. When DB_HOST
 *    is set these win, and DATABASE_URL and DIRECT_URL are ignored.
 * 2. One address: DATABASE_URL (and DIRECT_URL for migrations), with the password
 *    percent-encoded.
 *
 * This file has no imports, so prisma.config.ts can load it too.
 */
type Env = Record<string, string | undefined>;
export type DbParts = { host: string; port: number; user: string; password: string; database: string; ssl: boolean };

const clean = (value: string | undefined) => (value ?? "").trim().replace(/^(['"])(.*)\1$/, "$2");
const isLocal = (host: string) => /^(localhost|127\.0\.0\.1|::1|\[::1\]|host\.docker\.internal)$/i.test(host);

/** The separate settings, or null when DB_HOST is not set. */
export function dbParts(env: Env = process.env): DbParts | null {
  const host = clean(env.DB_HOST);
  if (!host) return null;
  const sslSetting = clean(env.DB_SSL).toLowerCase();
  return {
    host,
    port: Number(clean(env.DB_PORT)) || 5432,
    user: clean(env.DB_USER) || "postgres",
    // Not trimmed inside: a password may start or end with any character except the quotes that wrap it.
    password: (env.DB_PASSWORD ?? "").replace(/^(['"])(.*)\1$/, "$2"),
    database: clean(env.DB_NAME) || "postgres",
    // Encrypted by default for anything that is not this machine. DB_SSL=false turns it off, DB_SSL=true forces it on.
    ssl: sslSetting ? !["false", "0", "off", "no"].includes(sslSetting) : !isLocal(host),
  };
}

/** The same settings as one address, with every part encoded. Used by migrations, which only accept an address. */
export function partsToUrl(parts: DbParts, port = parts.port) {
  const host = parts.host.includes(":") && !parts.host.startsWith("[") ? `[${parts.host}]` : parts.host;
  return `postgresql://${encodeURIComponent(parts.user)}:${encodeURIComponent(parts.password)}@${host}:${port}/${encodeURIComponent(parts.database)}${parts.ssl ? "?sslmode=require" : ""}`;
}

/**
 * The address migrations connect to. Poolers in transaction mode (Supabase port 6543) cannot run
 * migrations, so DB_MIGRATE_PORT may name the session port (5432); otherwise DB_PORT is used.
 */
export function migrationUrl(env: Env = process.env) {
  const parts = dbParts(env);
  if (parts) return partsToUrl(parts, Number(clean(env.DB_MIGRATE_PORT)) || parts.port);
  return clean(env.DIRECT_URL) || clean(env.DATABASE_URL);
}

/** What the app itself connects with: discrete settings when DB_HOST is set, otherwise the address. Null when neither is set. */
export function runtimeConnection(env: Env = process.env): { parts: DbParts } | { connectionString: string } | null {
  const parts = dbParts(env);
  if (parts) return { parts };
  const connectionString = clean(env.DATABASE_URL);
  return connectionString ? { connectionString } : null;
}
