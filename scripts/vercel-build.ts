/**
 * Build command on Vercel (vercel.json → "buildCommand": "npm run vercel-build").
 *
 * Production deployments:
 *   1. check the production configuration and stop on errors,
 *   2. apply pending migrations (prisma migrate deploy, via DIRECT_DATABASE_URL),
 *   3. create any missing default plans (existing plans are never changed),
 *   4. build the app.
 * Preview deployments only build, unless MIGRATE_ON_BUILD=true is set for
 * them, which should only be done when previews use their own database
 * (e.g. a Neon branch per preview). Never point previews at production.
 *
 * Migrations run before the new code goes live, so they must be backwards
 * compatible with the running version (add first, remove in a later deploy).
 */
import { execFileSync } from "node:child_process";
import { checkProductionConfig } from "@/lib/production-config";

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: "inherit", env: process.env });

async function main() {
  const vercelEnv = process.env.VERCEL_ENV ?? "development";
  const isProduction = vercelEnv === "production";
  const migrate = isProduction ? process.env.MIGRATE_ON_BUILD !== "false" : process.env.MIGRATE_ON_BUILD === "true";
  console.log(`[vercel-build] environment=${vercelEnv} migrate=${migrate}`);

  if (isProduction) {
    const issues = checkProductionConfig({ ...process.env, NODE_ENV: "production" });
    for (const issue of issues) console.log(`[vercel-build] ${issue.severity.toUpperCase()} ${issue.variable}: ${issue.problem}`);
    if (issues.some((i) => i.severity === "error")) {
      console.error("[vercel-build] Fix the configuration errors above (Vercel → Settings → Environment Variables), then redeploy.");
      process.exit(1);
    }
  }

  if (migrate) {
    run("npx", ["prisma", "migrate", "deploy"]);
    run("npx", ["tsx", "--conditions=react-server", "scripts/seed-plans.ts"]);
  }

  run("npx", ["next", "build"]);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
