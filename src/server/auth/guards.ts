import "server-only";
import { redirect, unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { toErrorResponse } from "@/lib/api";
import { toFieldErrors } from "@/lib/validation/website";
import {
  ForbiddenError,
  NoActiveOrganizationError,
  UnauthorizedError,
  isAppError,
  type ActionResult,
} from "@/lib/errors";
import { logger, serializeError } from "@/lib/logger";
import { authorize } from "./authorize";
import { getAuthContext } from "./context";
import type { Permission } from "./permissions";
import type { AuthContext } from "./types";

/**
 * Entry-point guards. Every protected page, Server Action and Route Handler
 * goes through one of these, which:
 *   1. authenticates (verified session → AuthContext), and
 *   2. optionally checks a permission up front.
 * Services check their own permissions too, so a missed guard can't skip
 * authorization.
 */

export const SIGN_IN_PATH = "/sign-in";
export const ONBOARDING_PATH = "/onboarding";

/** For Server Components: redirects instead of throwing on auth failures. */
export async function requirePageAuth(): Promise<AuthContext> {
  try {
    return await getAuthContext();
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect(SIGN_IN_PATH);
    if (error instanceof NoActiveOrganizationError || error instanceof ForbiddenError) {
      redirect(ONBOARDING_PATH);
    }
    throw error;
  }
}

/**
 * For Server Actions. Returns an ActionResult instead of throwing, so forms
 * can show the message. Input is passed to `fn` untouched: it must not
 * contain (and is never used for) the organisation, which comes from `ctx`.
 */
export async function runAuthedAction<T>(
  permission: Permission | null,
  fn: (ctx: AuthContext) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const ctx = await getAuthContext();
    if (permission) authorize(ctx, permission);
    return { ok: true, data: await fn(ctx) };
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, error: toActionError(error) };
  }
}

type ActionError = Extract<ActionResult<never>, { ok: false }>["error"];

function toActionError(error: unknown): ActionError {
  if (isAppError(error)) return { code: error.code, message: error.message, details: error.details };
  if (error instanceof ZodError) {
    return {
      code: "VALIDATION_ERROR",
      message: "Please fix the highlighted fields",
      fieldErrors: toFieldErrors(error),
    };
  }
  logger.error("Unhandled action error", { error: serializeError(error) });
  return { code: "INTERNAL_ERROR", message: "Something went wrong" };
}

type AuthedRouteHandler<Params> = (
  request: Request,
  context: { auth: AuthContext; params: Params },
) => Promise<Response>;

/**
 * For Route Handlers. Unauthenticated → 401, no organisation or missing
 * permission → 403, other AppErrors → their status, anything else → 500.
 */
export function withAuth<Params = Record<string, never>>(
  permission: Permission | null,
  handler: AuthedRouteHandler<Params>,
) {
  return async (request: Request, context: { params: Promise<Params> }): Promise<Response> => {
    try {
      const auth = await getAuthContext();
      if (permission) authorize(auth, permission);
      return await handler(request, { auth, params: await context.params });
    } catch (error) {
      unstable_rethrow(error);
      return toErrorResponse(error);
    }
  };
}
