export type GoogleErrorKind =
  | "expired" // refresh token revoked or expired: reconnect
  | "forbidden" // no access to the property (permission removed)
  | "not_found"
  | "bad_request"
  | "quota" // 429 / rate or quota exceeded: retry later
  | "unavailable" // network or 5xx
  | "timeout"
  | "not_configured";

const RETRYABLE: GoogleErrorKind[] = ["quota", "unavailable", "timeout"];

export class GoogleApiError extends Error {
  readonly kind: GoogleErrorKind;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(kind: GoogleErrorKind, message: string, options: { status?: number; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "GoogleApiError";
    this.kind = kind;
    this.retryable = RETRYABLE.includes(kind);
    this.status = options.status;
  }
}

export const isGoogleApiError = (e: unknown): e is GoogleApiError => e instanceof GoogleApiError;
