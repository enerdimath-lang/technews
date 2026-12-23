import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Migrations need a direct connection; poolers such as PgBouncer break them.
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || "" },
});
