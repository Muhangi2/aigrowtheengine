export type WordPressErrorKind =
  | "authentication" // 401: wrong username or application password
  | "forbidden" // 403: the user lacks a capability
  | "not_found" // 404: post or REST API missing
  | "bad_request" // 400: WordPress rejected the data
  | "conflict" // a post with this slug exists that we didn't create
  | "rate_limited" // 429
  | "unavailable" // network error or 5xx
  | "timeout"
  | "invalid_response"; // not the WordPress REST API, or unexpected shape

const RETRYABLE: WordPressErrorKind[] = ["rate_limited", "unavailable", "timeout"];

/** Every WordPress failure maps to this; `retryable` decides whether the job retries. */
export class WordPressError extends Error {
  readonly kind: WordPressErrorKind;
  readonly retryable: boolean;
  readonly status?: number;
  /** WordPress's own error code, e.g. "rest_cannot_create". */
  readonly code?: string;

  constructor(kind: WordPressErrorKind, message: string, options: { status?: number; code?: string; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "WordPressError";
    this.kind = kind;
    this.retryable = RETRYABLE.includes(kind);
    this.status = options.status;
    this.code = options.code;
  }
}

export const isWordPressError = (e: unknown): e is WordPressError => e instanceof WordPressError;
