import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { ResponseUsage } from "openai/resources/responses/responses";
import { AiProviderError } from "./errors";
import type { AiProvider, StructuredRequest, StructuredResult, TokenUsage } from "./types";

/**
 * OpenAI implementation using the Responses API with strict structured
 * outputs: the model's reply is constrained to the JSON schema generated
 * from our Zod schema, and parsed back through Zod by the SDK.
 */
export class OpenAiProvider implements AiProvider {
  readonly name = "openai";
  private readonly client: OpenAI;

  constructor(options: { apiKey: string; client?: OpenAI }) {
    this.client =
      options.client ??
      new OpenAI({
        apiKey: options.apiKey,
        // Quick retries for blips. Longer outages are retried by the workflow step.
        maxRetries: 2,
        timeout: 180_000,
      });
  }

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    let response;
    try {
      response = await this.client.responses.parse(
        {
          model: request.model,
          instructions: request.instructions,
          input: request.input,
          max_output_tokens: request.maxOutputTokens,
          text: { format: zodTextFormat(request.schema, request.schemaName) },
          metadata: request.metadata,
          // Don't keep generated content on the provider side.
          store: false,
        },
        request.timeoutMs ? { timeout: request.timeoutMs } : undefined,
      );
    } catch (error) {
      throw mapOpenAiError(error);
    }

    const usage = toUsage(response.usage);
    const requestId = (response as { _request_id?: string | null })._request_id ?? null;

    const refusal = response.output
      .flatMap((item) => (item.type === "message" ? item.content : []))
      .find((part) => part.type === "refusal");
    if (refusal && "refusal" in refusal) {
      throw new AiProviderError("refusal", `The model declined: ${refusal.refusal}`, { requestId, usage });
    }

    if (response.status === "incomplete") {
      const reason = response.incomplete_details?.reason ?? "unknown";
      throw new AiProviderError("incomplete", `The response was cut off (${reason})`, { requestId, usage });
    }

    if (response.output_parsed === null || response.output_parsed === undefined) {
      throw new AiProviderError("invalid_output", "The model returned no structured output", { requestId, usage });
    }

    return {
      data: response.output_parsed as T,
      usage,
      model: response.model,
      requestId,
      responseId: response.id,
    };
  }
}

function toUsage(usage: ResponseUsage | undefined | null): TokenUsage {
  return {
    inputTokens: usage?.input_tokens ?? 0,
    cachedInputTokens: usage?.input_tokens_details?.cached_tokens ?? 0,
    outputTokens: usage?.output_tokens ?? 0,
    reasoningTokens: usage?.output_tokens_details?.reasoning_tokens ?? 0,
    totalTokens: usage?.total_tokens ?? 0,
  };
}

/** Maps SDK errors to provider-neutral ones. Exported for tests. */
export function mapOpenAiError(error: unknown): AiProviderError {
  if (error instanceof AiProviderError) return error;
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return new AiProviderError("timeout", "The AI provider timed out", { cause: error });
  }
  if (error instanceof OpenAI.APIConnectionError) {
    return new AiProviderError("unavailable", "Couldn't reach the AI provider", { cause: error });
  }
  if (error instanceof OpenAI.APIError) {
    const base = { cause: error, status: error.status, requestId: error.requestID };
    if (error.status === 401 || error.status === 403) {
      return new AiProviderError("authentication", "The AI provider rejected our credentials", base);
    }
    if (error.status === 429) {
      // OpenAI uses 429 both for rate limits and for an exhausted account.
      return error.code === "insufficient_quota"
        ? new AiProviderError("quota_exceeded", "The AI provider account has run out of credit", base)
        : new AiProviderError("rate_limited", "The AI provider is rate limiting requests", base);
    }
    if (error.status && error.status >= 500) {
      return new AiProviderError("unavailable", "The AI provider had an error", base);
    }
    if (error.status === 400 || error.status === 404 || error.status === 422) {
      return new AiProviderError("bad_request", `The AI request was rejected: ${error.message}`, base);
    }
    return new AiProviderError("unavailable", `AI provider error (${error.status})`, base);
  }
  // Thrown by the SDK when the output can't be parsed into the schema.
  if (error instanceof Error && /parse|schema|zod|JSON/i.test(error.message)) {
    return new AiProviderError("invalid_output", "The AI output didn't match the expected format", { cause: error });
  }
  return new AiProviderError("unavailable", error instanceof Error ? error.message : "Unknown AI error", { cause: error });
}
