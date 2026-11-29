import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { AppError, isAppError } from "@/lib/errors";
import { logger, serializeError } from "@/lib/logger";

/** Standard JSON shape for API errors. */
export type ApiErrorBody = {
  error: { code: string; message: string; details?: unknown };
};

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return Response.json(data, init);
}

export function jsonError(error: AppError) {
  const body: ApiErrorBody = {
    error: { code: error.code, message: error.message, details: error.details },
  };
  return Response.json(body, { status: error.status });
}

/**
 * Converts any thrown value into a JSON error response.
 * Known errors keep their status and message; unexpected ones are logged
 * and returned as a generic 500 so internals never leak to clients.
 */
export function toErrorResponse(error: unknown) {
  if (isAppError(error)) return jsonError(error);

  if (error instanceof ZodError) {
    return jsonError(
      new AppError("VALIDATION_ERROR", "Invalid request", { details: error.issues }),
    );
  }

  logger.error("Unhandled API error", { error: serializeError(error) });
  return jsonError(new AppError("INTERNAL_ERROR", "Something went wrong"));
}

type RouteHandler<Ctx> = (request: Request, context: Ctx) => Promise<Response>;

/** Wraps a Route Handler so thrown errors become consistent JSON responses. */
export function withErrorHandling<Ctx = unknown>(handler: RouteHandler<Ctx>): RouteHandler<Ctx> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      // Let Next.js control-flow errors (notFound, redirect, prerender bail-outs) through.
      unstable_rethrow(error);
      return toErrorResponse(error);
    }
  };
}
