import "dotenv/config";
import { defineConfig } from "prisma/config";

// The Prisma CLI (migrate, generate, studio) reads its connection string here.
// The running app connects through the driver adapter in src/lib/db.ts.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
