import "server-only";
import { getServerEnv } from "@/lib/env";
import { AiProviderError } from "./errors";
import { OpenAiProvider } from "./openai-provider";
import type { AiProvider } from "./types";

let provider: AiProvider | undefined;

/** The configured AI provider. Throws a `not_configured` error without an API key. */
export function getAiProvider(): AiProvider {
  if (provider) return provider;
  const { OPENAI_API_KEY } = getServerEnv();
  if (!OPENAI_API_KEY) {
    throw new AiProviderError("not_configured", "AI generation isn't configured. Set OPENAI_API_KEY.");
  }
  provider = new OpenAiProvider({ apiKey: OPENAI_API_KEY });
  return provider;
}

export function isAiConfigured(): boolean {
  return Boolean(getServerEnv().OPENAI_API_KEY);
}

export function getDefaultModel(): string {
  return getServerEnv().OPENAI_MODEL;
}
