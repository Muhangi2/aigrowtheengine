import type { z } from "zod";

/**
 * Provider-neutral contract for AI calls. Business logic depends on this,
 * never on a vendor SDK, so the provider can be swapped or mocked.
 */

export type TokenUsage = {
  inputTokens: number;
  /** Input tokens served from the provider's prompt cache (cheaper). */
  cachedInputTokens: number;
  outputTokens: number;
  /** Reasoning tokens (included in outputTokens). */
  reasoningTokens: number;
  totalTokens: number;
};

export type StructuredRequest<T> = {
  model: string;
  /** System-level instructions. */
  instructions: string;
  /** The task input (brief). */
  input: string;
  /** Output schema. Providers that support it enforce this natively. */
  schema: z.ZodType<T>;
  schemaName: string;
  maxOutputTokens: number;
  /** Abort if the provider takes longer than this. */
  timeoutMs?: number;
  /** Opaque tags for provider-side logs (no personal data). */
  metadata?: Record<string, string>;
};

export type StructuredResult<T> = {
  data: T;
  usage: TokenUsage;
  model: string;
  /** Provider request ID, for support tickets. */
  requestId: string | null;
  responseId: string | null;
};

export interface AiProvider {
  readonly name: string;
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
}
