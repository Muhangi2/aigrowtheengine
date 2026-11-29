/**
 * Checks an environment against the production requirements, printing
 * variable names and problems (never values).
 *
 *   vercel env pull .env.production.local --environment=production
 *   npm run env:check -- .env.production.local
 *
 * Without a file argument, checks the current process environment.
 * Exits with status 1 if there are errors.
 */
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { checkProductionConfig } from "@/lib/production-config";

const file = process.argv[2];
const env = file ? parse(readFileSync(file)) : process.env;
const issues = checkProductionConfig({ ...env, NODE_ENV: "production" });

if (issues.length === 0) console.log("✓ Production configuration looks complete.");
for (const issue of issues) console.log(`${issue.severity === "error" ? "✗ ERROR  " : "! WARNING"} ${issue.variable}: ${issue.problem}`);
process.exitCode = issues.some((i) => i.severity === "error") ? 1 : 0;
