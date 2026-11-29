import "dotenv/config";
import { defineConfig } from "prisma/config";

// The Prisma CLI (migrate, generate, studio) reads its connection string here.
// The running app connects through the driver adapter in src/lib/db.ts.
// Managed Postgres: DATABASE_URL is the pooled URL the app uses; migrations
// need a direct (non-pooled) connection, given as DIRECT_DATABASE_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DIRECT_DATABASE_URL"] || process.env["DATABASE_URL"],
  },
});
