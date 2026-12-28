import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { runtimeConnection } from "@/modules/shared/dbConfig";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const connection = runtimeConnection();
  if (!connection) throw new Error("The database is not configured. Set DB_HOST, DB_USER, DB_PASSWORD and DB_NAME, or DATABASE_URL. See .env.example.");
  // A small pool: serverless hosts run many instances against one database.
  // query_timeout is enforced by the driver, so it also works through poolers that reject server settings.
  const pool = { max: 5, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000, query_timeout: 30_000 };
  if ("connectionString" in connection) return new PrismaClient({ adapter: new PrismaPg({ connectionString: connection.connectionString, ...pool }) });
  const { host, port, user, password, database, ssl } = connection.parts;
  // Hosted poolers present a certificate from their own authority, so the connection is encrypted without checking the chain.
  return new PrismaClient({ adapter: new PrismaPg({ host, port, user, password, database, ssl: ssl ? { rejectUnauthorized: false } : false, ...pool }) });
}

export function db(): PrismaClient {
  return (globalForPrisma.prisma ??= createClient());
}
