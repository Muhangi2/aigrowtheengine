import { execFileSync } from "node:child_process";
import { Client } from "pg";
import type { TestProject } from "vitest/node";

/** Creates the test database if needed and applies all migrations to it. */
export default async function globalSetup(project: TestProject) {
  // Resolved (and checked to end in "_test") in vitest.config.mts.
  const testUrl = new URL(project.config.env.DATABASE_URL as string);
  const dbName = testUrl.pathname.slice(1);

  const adminUrl = new URL(testUrl);
  adminUrl.pathname = "/postgres";
  adminUrl.search = "";

  const admin = new Client({ connectionString: adminUrl.toString() });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error(
      `Can't reach PostgreSQL at ${adminUrl.host}. Is it running? (npm run db:up)`,
      { cause: error },
    );
  }
  try {
    const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (!rowCount) {
      // Identifier can't be parameterised; the name is validated to end in _test.
      await admin.query(`CREATE DATABASE "${dbName.replaceAll('"', '""')}"`);
    }
  } finally {
    await admin.end();
  }

  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testUrl.toString(), DIRECT_DATABASE_URL: testUrl.toString() },
    stdio: "pipe",
  });
}
