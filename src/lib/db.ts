import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  return new PrismaClient({
    // A small pool: serverless hosts run many instances against one database.
    adapter: new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 10_000 }),
  });
}

export function db(): PrismaClient {
  return (globalForPrisma.prisma ??= createClient());
}
