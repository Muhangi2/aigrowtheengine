import { logger, serializeError } from "@/lib/logger";

/**
 * Error reporting without extra infrastructure.
 *
 * Every unexpected error goes through reportError, which writes one
 * structured "error" log line with a stable `fingerprint` (Vercel captures
 * these; filter or alert on `level:error`, or forward them with a log drain).
 *
 * Optionally, ERROR_ALERT_WEBHOOK_URL sends a short alert (JSON with a `text`
 * field, which Slack incoming webhooks accept) for each error. Alerts never
 * contain request headers, cookies, bodies or secrets, only the error name,
 * message, where it happened and IDs.
 *
 * To adopt a dedicated tool later (Sentry, Datadog…), change this function.
 */

export type ErrorReportContext = {
  /** Where it happened, e.g. "request", "action", "api", "workflow". */
  source: string;
  route?: string;
  method?: string;
  organizationId?: string;
  workflowRunId?: string;
  [key: string]: unknown;
};

function fingerprint(source: string, name: string, message: string) {
  // Strip IDs and numbers so the same error groups together.
  const normalized = message.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id").replace(/\d+/g, ":n").slice(0, 120);
  return `${source}:${name}:${normalized}`;
}

export async function reportError(error: unknown, context: ErrorReportContext) {
  const serialized = serializeError(error);
  const name = "name" in serialized ? String(serialized.name) : "Error";
  const digest = typeof error === "object" && error !== null && "digest" in error ? String((error as { digest: unknown }).digest) : undefined;
  const entry = { ...context, error: serialized, digest, fingerprint: fingerprint(context.source, name, serialized.message) };
  logger.error("Unexpected error", entry);

  const url = process.env.ERROR_ALERT_WEBHOOK_URL;
  if (!url || process.env.NODE_ENV !== "production") return;
  try {
    const where = [context.source, context.method, context.route].filter(Boolean).join(" ");
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: `AI Growth Engine error (${process.env.VERCEL_ENV ?? "production"}): ${name}: ${serialized.message.slice(0, 300)} [${where}]${digest ? ` digest ${digest}` : ""}`,
        fingerprint: entry.fingerprint,
        organizationId: context.organizationId,
        workflowRunId: context.workflowRunId,
      }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Alerting must never break the request.
  }
}
