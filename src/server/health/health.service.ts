import "server-only";
import { getDb } from "@/lib/db";
import { logger, serializeError } from "@/lib/logger";
import { checkProductionConfig, summarizeIssues } from "@/lib/production-config";

export type CheckStatus = "ok" | "error";

export type HealthCheck = {
  status: CheckStatus;
  latencyMs: number;
  message?: string;
};

export type HealthReport = {
  status: CheckStatus;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    database: HealthCheck;
    config: HealthCheck;
  };
};

const DB_TIMEOUT_MS = 3000;

async function checkDatabase(): Promise<HealthCheck> {
  const started = performance.now();
  try {
    await Promise.race([
      getDb().$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Timed out after ${DB_TIMEOUT_MS}ms`)), DB_TIMEOUT_MS),
      ),
    ]);
    return { status: "ok", latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    logger.error("Database health check failed", { error: serializeError(error) });
    return {
      status: "error",
      latencyMs: Math.round(performance.now() - started),
      message: "Database unreachable",
    };
  }
}

/**
 * Production configuration (see src/lib/production-config.ts). Publicly
 * reports counts only; the details are in the start-up logs and
 * `npm run env:check`.
 */
function checkConfig(env: Record<string, string | undefined> = process.env): HealthCheck {
  if (env.NODE_ENV !== "production") return { status: "ok", latencyMs: 0, message: "Checked in production only" };
  const { errors, warnings } = summarizeIssues(checkProductionConfig(env));
  if (errors > 0) return { status: "error", latencyMs: 0, message: `${errors} configuration error(s), ${warnings} warning(s); see logs` };
  return { status: "ok", latencyMs: 0, ...(warnings ? { message: `${warnings} configuration warning(s); see logs` } : {}) };
}

/** Runs all dependency checks. Overall status is "error" if any check fails. */
export async function getHealthReport(): Promise<HealthReport> {
  const database = await checkDatabase();
  const checks = { database, config: checkConfig() };
  const status: CheckStatus = Object.values(checks).every((c) => c.status === "ok")
    ? "ok"
    : "error";

  return {
    status,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    checks,
  };
}
