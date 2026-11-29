import "dotenv/config";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Integration tests run against a separate database so they never touch dev
 * data. Uses TEST_DATABASE_URL if set, otherwise DATABASE_URL with "_test"
 * appended to the database name.
 */
function getTestDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) {
    throw new Error("Set DATABASE_URL (or TEST_DATABASE_URL) to run tests.");
  }

  const url = new URL(base);
  if (!explicit) url.pathname = `${url.pathname.slice(1)}_test`;

  const dbName = url.pathname.slice(1);
  // Tests truncate every table, so refuse anything that isn't clearly a test DB.
  if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing to run tests against "${dbName}": name must end in "_test".`);
  }
  return url.toString();
}

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": fromRoot("./src"),
      "server-only": fromRoot("./tests/setup/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    globalSetup: ["./tests/setup/global-setup.ts"],
    env: {
      DATABASE_URL: getTestDatabaseUrl(),
      // Throwaway key for tests only.
      CREDENTIALS_ENCRYPTION_KEY: Buffer.from("0123456789abcdef0123456789abcdef").toString("base64"),
      CREDENTIALS_ENCRYPTION_KEY_VERSION: "1",
    },
    // Integration test files share one database; run them one at a time.
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 60_000,
  },
});
