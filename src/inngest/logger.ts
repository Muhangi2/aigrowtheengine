import type { Logger as InngestLogger } from "inngest";
import { logger } from "@/lib/logger";

type LogArg = unknown;

/**
 * Routes Inngest's logs (the `logger` passed to workflow handlers) through
 * our structured logger. Accepts both pino-style `(context, message)` and
 * plain `(message, ...rest)` calls.
 */
/** Errors have non-enumerable fields and log as {}; turn them into plain objects. */
function plain(value: unknown, depth = 0): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack, ...(value.cause ? { cause: plain(value.cause, depth + 1) } : {}) };
  }
  if (Array.isArray(value)) return depth > 3 ? "[…]" : value.map((v) => plain(v, depth + 1));
  if (value && typeof value === "object") {
    if (depth > 3) return "[…]";
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v, depth + 1)]));
  }
  return value;
}

function toEntry(args: LogArg[]): [string, Record<string, unknown> | undefined] {
  const [first, second, ...rest] = args;
  // pino style: (context, message, ...)
  if (first && typeof first === "object" && !(first instanceof Error)) {
    const context = plain(first) as Record<string, unknown>;
    return [typeof second === "string" ? second : "inngest", rest.length ? { ...context, extra: plain(rest) } : context];
  }
  if (first instanceof Error) {
    return [first.message, { error: plain(first) }];
  }
  // string first: (message, ...details)
  const extra = [second, ...rest].filter((a) => a !== undefined).map((a) => plain(a));
  if (extra.length === 1 && extra[0] && typeof extra[0] === "object" && !Array.isArray(extra[0])) {
    return [String(first ?? ""), extra[0] as Record<string, unknown>];
  }
  return [String(first ?? ""), extra.length ? { extra } : undefined];
}

export const inngestLogger: InngestLogger = {
  debug: (...args: LogArg[]) => logger.debug(...toEntry(args)),
  info: (...args: LogArg[]) => logger.info(...toEntry(args)),
  warn: (...args: LogArg[]) => logger.warn(...toEntry(args)),
  error: (...args: LogArg[]) => logger.error(...toEntry(args)),
};
