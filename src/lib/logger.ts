type LogLevel = "debug" | "info" | "warn" | "error";
type LogContext = Record<string, unknown>;

/**
 * Minimal structured logger. Emits one JSON line per entry in production
 * (readable by Vercel and most log drains) and pretty output in development.
 * Swap the implementation here if a logging service is added later.
 */
function log(level: LogLevel, message: string, context?: LogContext) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;

  const entry = {
    level,
    message,
    time: new Date().toISOString(),
    ...context,
  };

  const write =
    level === "error"
      ? console.error
      : level === "warn"
        ? console.warn
        : console.log;

  if (process.env.NODE_ENV === "production") {
    write(JSON.stringify(entry));
  } else {
    write(`[${level}] ${message}`, context ?? "");
  }
}

export const logger = {
  debug: (message: string, context?: LogContext) => log("debug", message, context),
  info: (message: string, context?: LogContext) => log("info", message, context),
  warn: (message: string, context?: LogContext) => log("warn", message, context),
  error: (message: string, context?: LogContext) => log("error", message, context),
};

/** Serialises an unknown thrown value into something safe to log. */
export function serializeError(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }
  return { message: String(error) };
}
