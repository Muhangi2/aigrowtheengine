import type { TokenUsage } from "./types";

/**
 * USD per 1M tokens, standard processing, short context (≤272K input).
 * Source: https://developers.openai.com/api/docs/pricing (checked 2026-11-29).
 * Update when prices or models change. Unknown models get no estimate
 * (cost is recorded as unknown and token limits still apply).
 */
export const MODEL_PRICING: Record<string, { input: number; cachedInput: number; output: number }> = {
  "gpt-5.5": { input: 5.0, cachedInput: 0.5, output: 30.0 },
  "gpt-5": { input: 1.25, cachedInput: 0.125, output: 10.0 },
  "gpt-5-mini": { input: 0.25, cachedInput: 0.025, output: 2.0 },
};

/** Matches dated snapshots too, e.g. "gpt-5.5-2026-04-01" → "gpt-5.5". */
function priceFor(model: string) {
  if (MODEL_PRICING[model]) return MODEL_PRICING[model];
  const base = Object.keys(MODEL_PRICING)
    .sort((a, b) => b.length - a.length)
    .find((key) => model.startsWith(`${key}-2`));
  return base ? MODEL_PRICING[base] : undefined;
}

export type CostBreakdown = { inputUsd: number; outputUsd: number; totalUsd: number };

export function estimateCost(model: string, usage: TokenUsage): CostBreakdown | null {
  const price = priceFor(model);
  if (!price) return null;
  const uncached = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  const inputUsd = (uncached * price.input + usage.cachedInputTokens * price.cachedInput) / 1_000_000;
  const outputUsd = (usage.outputTokens * price.output) / 1_000_000;
  const round = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
  return { inputUsd: round(inputUsd), outputUsd: round(outputUsd), totalUsd: round(inputUsd + outputUsd) };
}
