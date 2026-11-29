import type { Instrumentation } from "next";

/**
 * Runs once per server instance. In production, logs configuration problems
 * at start-up (names only, never values) so a misconfigured deployment is
 * visible in the logs straight away.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { checkProductionConfig } = await import("@/lib/production-config");
  const { logger } = await import("@/lib/logger");
  for (const issue of checkProductionConfig(process.env)) {
    logger[issue.severity === "error" ? "error" : "warn"]("Configuration problem", { variable: issue.variable, problem: issue.problem });
  }
}

/** Server errors Next.js catches while rendering, in Route Handlers, Server Actions or the proxy. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/lib/monitoring");
  await reportError(error, {
    source: "request",
    method: request.method,
    route: context.routePath,
    // Path without the query string (it may contain user input).
    path: request.path.split("?")[0],
    routeType: context.routeType,
  });
};
