import "dotenv/config";
import { defineConfig } from "prisma/config";
import { migrationUrl } from "./src/modules/shared/dbConfig";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Migrations need a direct or session-mode connection; poolers in transaction mode break them.
  // Built from DB_HOST and friends when they are set, otherwise DIRECT_URL, then DATABASE_URL.
  datasource: { url: migrationUrl() },
});
