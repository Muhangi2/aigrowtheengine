/**
 * Application error types. Throw these from server code for failures the
 * caller should see; anything else is treated as an unexpected 500.
 */
export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "QUOTA_EXCEEDED"
  | "PAYMENT_REQUIRED"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  VALIDATION_ERROR: 422,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  QUOTA_EXCEEDED: 429,
  PAYMENT_REQUIRED: 402,
  RATE_LIMITED: 429,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, options?: { details?: unknown; cause?: unknown }) {
    super(message, { cause: options?.cause });
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = options?.details;
  }
}

export class NotFoundError extends AppError {
  constructor(resource = "Resource") {
    super("NOT_FOUND", `${resource} not found`);
    this.name = "NotFoundError";
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid input", details?: unknown) {
    super("VALIDATION_ERROR", message, { details });
    this.name = "ValidationError";
  }
}

/** The request conflicts with current state (duplicate, last owner…). */
export class ConflictError extends AppError {
  constructor(message: string, options?: { details?: unknown }) {
    super("CONFLICT", message, options);
    this.name = "ConflictError";
  }
}

/** No signed-in user. */
export class UnauthorizedError extends AppError {
  constructor(message = "You must be signed in") {
    super("UNAUTHORIZED", message);
    this.name = "UnauthorizedError";
  }
}

/** Signed in, but not allowed to do this. */
export class ForbiddenError extends AppError {
  constructor(message = "You don't have permission to do that") {
    super("FORBIDDEN", message);
    this.name = "ForbiddenError";
  }
}

/** Signed in, but no organisation is selected (or the user has none yet). */
export class NoActiveOrganizationError extends AppError {
  constructor() {
    super("FORBIDDEN", "Select or create an organization to continue", {
      details: { reason: "NO_ACTIVE_ORGANIZATION" },
    });
    this.name = "NoActiveOrganizationError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Result type for server actions: model expected failures as values, not throws. */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: {
        code: ErrorCode;
        message: string;
        details?: unknown;
        /** One message per form field, for validation errors. */
        fieldErrors?: Record<string, string>;
      };
    };
