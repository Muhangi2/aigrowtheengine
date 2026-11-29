import { connection } from "next/server";
import { jsonOk, withErrorHandling } from "@/lib/api";
import { getHealthReport } from "@/server/health/health.service";

/**
 * GET /api/health
 * Liveness + dependency check for uptime monitors and deploy checks.
 * Returns 200 when all checks pass, 503 otherwise.
 */
export const GET = withErrorHandling(async () => {
  // Always run at request time; never serve a prerendered health result.
  await connection();

  const report = await getHealthReport();
  return jsonOk(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
});
