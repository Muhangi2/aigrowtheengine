import type { TokenUsage } from "./types";

export type AiErrorKind =
  | "not_configured" // no API key
  | "authentication" // bad key or no access to the model
  | "bad_request" // our request was invalid
  | "rate_limited" // 429: slow down, retry later
  | "quota_exceeded" // provider account out of credit
  | "timeout"
  | "unavailable" // network or 5xx
  | "refusal" // the model declined
  | "incomplete" // output cut off (e.g. token limit)
  | "invalid_output"; // didn't match the schema

const RETRYABLE: AiErrorKind[] = ["rate_limited", "timeout", "unavailable", "incomplete", "invalid_output"];

/**
 * Every provider failure is mapped to this, so callers can decide what to do
 * (retry, fail permanently, tell the user) without knowing the vendor.
 */
export class AiProviderError extends Error {
  readonly kind: AiErrorKind;
  readonly retryable: boolean;
  readonly status?: number;
  readonly requestId?: string | null;
  /** Tokens consumed before the failure (still billed). */
  readonly usage?: TokenUsage;

  constructor(
    kind: AiErrorKind,
    message: string,
    options: { cause?: unknown; status?: number; requestId?: string | null; usage?: TokenUsage } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AiProviderError";
    this.kind = kind;
    this.retryable = RETRYABLE.includes(kind);
    this.status = options.status;
    this.requestId = options.requestId;
    this.usage = options.usage;
  }
}

export function isAiProviderError(error: unknown): error is AiProviderError {
  return error instanceof AiProviderError;
}
