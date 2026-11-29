import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { describe, expect, it, vi } from "vitest";
import { AiProviderError } from "@/server/ai/errors";
import { OpenAiProvider, mapOpenAiError } from "@/server/ai/openai-provider";
import { estimateCost } from "@/server/ai/pricing";
import { generatedPageSchema } from "@/server/content/output-schema";
import { fakeGeneratedPage } from "../helpers/ai";

const usage = {
  input_tokens: 1200,
  input_tokens_details: { cached_tokens: 200 },
  output_tokens: 800,
  output_tokens_details: { reasoning_tokens: 100 },
  total_tokens: 2000,
};

function fakeClient(response: Record<string, unknown> | Error) {
  const parse = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return { id: "resp_1", model: "gpt-5.5-2026-04-01", status: "completed", output: [], usage, _request_id: "req_1", ...response };
  });
  return { client: { responses: { parse } } as unknown as OpenAI, parse };
}

const request = {
  model: "gpt-5.5",
  instructions: "Write.",
  input: "Brief",
  schema: generatedPageSchema,
  schemaName: "generated_page",
  maxOutputTokens: 1000,
};

describe("output schema", () => {
  it("converts to a strict JSON schema that OpenAI accepts", () => {
    const format = zodTextFormat(generatedPageSchema, "generated_page");
    expect(format.type).toBe("json_schema");
    expect(format.strict).toBe(true);
    const schema = format.schema as { required: string[]; additionalProperties: boolean; properties: Record<string, unknown> };
    // Strict mode: every property required, no extras.
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort());
  });

  it("accepts a well-formed page", () => {
    expect(generatedPageSchema.safeParse(fakeGeneratedPage()).success).toBe(true);
  });
});

describe("OpenAiProvider", () => {
  it("sends a strict structured-output request and returns parsed data with usage", async () => {
    const data = fakeGeneratedPage();
    const { client, parse } = fakeClient({ output_parsed: data });
    const result = await new OpenAiProvider({ apiKey: "x", client }).generateStructured(request);

    expect(result).toEqual({
      data,
      usage: { inputTokens: 1200, cachedInputTokens: 200, outputTokens: 800, reasoningTokens: 100, totalTokens: 2000 },
      model: "gpt-5.5-2026-04-01",
      requestId: "req_1",
      responseId: "resp_1",
    });
    const body = (parse.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(body).toMatchObject({ model: "gpt-5.5", instructions: "Write.", input: "Brief", max_output_tokens: 1000, store: false });
    expect((body.text as { format: { type: string; strict: boolean } }).format).toMatchObject({ type: "json_schema", strict: true });
  });

  it("reports refusals as a non-retryable error, keeping the usage", async () => {
    const { client } = fakeClient({
      output_parsed: null,
      output: [{ type: "message", content: [{ type: "refusal", refusal: "I can't help with that." }] }],
    });
    const error = await new OpenAiProvider({ apiKey: "x", client }).generateStructured(request).catch((e) => e);
    expect(error).toBeInstanceOf(AiProviderError);
    expect(error).toMatchObject({ kind: "refusal", retryable: false, usage: { inputTokens: 1200 } });
  });

  it("reports truncated output as retryable", async () => {
    const { client } = fakeClient({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output_parsed: null });
    const error = await new OpenAiProvider({ apiKey: "x", client }).generateStructured(request).catch((e) => e);
    expect(error).toMatchObject({ kind: "incomplete", retryable: true, message: expect.stringContaining("max_output_tokens") });
  });

  it("reports missing structured output as invalid", async () => {
    const { client } = fakeClient({ output_parsed: null });
    await expect(new OpenAiProvider({ apiKey: "x", client }).generateStructured(request)).rejects.toMatchObject({ kind: "invalid_output" });
  });
});

describe("mapOpenAiError", () => {
  const headers = new Headers();
  it.each([
    [new OpenAI.RateLimitError(429, { message: "slow down" }, "slow down", headers), "rate_limited", true],
    [new OpenAI.RateLimitError(429, { code: "insufficient_quota" }, "no credit", headers), "quota_exceeded", false],
    [new OpenAI.AuthenticationError(401, { message: "bad key" }, "bad key", headers), "authentication", false],
    [new OpenAI.BadRequestError(400, { message: "bad" }, "bad", headers), "bad_request", false],
    [new OpenAI.InternalServerError(500, { message: "oops" }, "oops", headers), "unavailable", true],
    [new OpenAI.APIConnectionTimeoutError(), "timeout", true],
    [new OpenAI.APIConnectionError({ message: "ECONNRESET" }), "unavailable", true],
  ])("maps %s to %s", (error, kind, retryable) => {
    expect(mapOpenAiError(error)).toMatchObject({ kind, retryable });
  });

  it("is used for errors thrown by the SDK", async () => {
    const { client } = fakeClient(new OpenAI.RateLimitError(429, {}, "slow", headers));
    await expect(new OpenAiProvider({ apiKey: "x", client }).generateStructured(request)).rejects.toMatchObject({ kind: "rate_limited" });
  });
});

describe("estimateCost", () => {
  it("prices gpt-5.5 with cached input at the discounted rate", () => {
    // 1M uncached input ($5) + 1M cached ($0.50) + 1M output ($30)
    expect(
      estimateCost("gpt-5.5", { inputTokens: 2_000_000, cachedInputTokens: 1_000_000, outputTokens: 1_000_000, reasoningTokens: 0, totalTokens: 3_000_000 }),
    ).toEqual({ inputUsd: 5.5, outputUsd: 30, totalUsd: 35.5 });
  });

  it("recognises dated model snapshots", () => {
    expect(estimateCost("gpt-5-mini-2026-01-15", { inputTokens: 1_000_000, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0 })?.totalUsd).toBe(0.25);
  });

  it("returns null for models without known pricing rather than guessing", () => {
    expect(estimateCost("some-new-model", { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, totalTokens: 2 })).toBeNull();
  });
});
