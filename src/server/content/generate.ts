import { AppError } from "@/lib/errors";
import { isAiProviderError } from "@/server/ai/errors";
import { estimateCost } from "@/server/ai/pricing";
import type { AiProvider, TokenUsage } from "@/server/ai/types";
import type { ContentBrief } from "./brief";
import { generatedPageSchema } from "./output-schema";
import {
  PAGE_GENERATION_INSTRUCTIONS,
  PROMPT_VERSION,
  buildPageGenerationInput,
  buildRetryFeedback,
} from "./prompts/page-generation";
import { toMarkdown, validateGeneratedPage, type CleanGeneratedPage, type ValidationReport } from "./validate";

/**
 * Generates and validates one page. Provider-agnostic and free of database
 * access: usage is reported through `onUsage` so the caller decides how to
 * record it.
 *
 * If the output fails validation, it asks once more with specific feedback.
 * That keeps cost bounded (at most `maxAttempts` calls) while recovering from
 * the usual problems (too short, missing sections).
 */

export type GenerationResult = {
  page: CleanGeneratedPage;
  markdown: string;
  report: ValidationReport;
  model: string;
  promptVersion: string;
  calls: number;
  usage: TokenUsage;
  costUsd: number | null;
};

export class ContentValidationError extends AppError {
  readonly report: ValidationReport;
  constructor(report: ValidationReport) {
    super("VALIDATION_ERROR", `The generated content failed validation: ${report.errors.map((e) => e.message).join(" ")}`, {
      details: report,
    });
    this.name = "ContentValidationError";
    this.report = report;
  }
}

export const MAX_OUTPUT_TOKENS = 16_000;

export async function generatePageContent(options: {
  brief: ContentBrief;
  provider: AiProvider;
  model: string;
  maxAttempts?: number;
  /** Called after every provider call, including ones that fail validation or error after using tokens. */
  onUsage: (call: { index: number; model: string; usage: TokenUsage }) => Promise<void>;
  metadata?: Record<string, string>;
}): Promise<GenerationResult> {
  const { brief, provider, onUsage } = options;
  const maxAttempts = options.maxAttempts ?? 2;
  const total: TokenUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0 };
  let costUsd: number | null = 0;
  let feedback = "";
  let lastReport: ValidationReport | null = null;

  const addUsage = async (index: number, model: string, usage: TokenUsage) => {
    for (const key of Object.keys(total) as (keyof TokenUsage)[]) total[key] += usage[key];
    const cost = estimateCost(model, usage);
    costUsd = cost && costUsd !== null ? costUsd + cost.totalUsd : null;
    await onUsage({ index, model, usage });
  };

  for (let index = 1; index <= maxAttempts; index++) {
    let result;
    try {
      result = await provider.generateStructured({
        model: options.model,
        instructions: PAGE_GENERATION_INSTRUCTIONS,
        input: buildPageGenerationInput(brief) + feedback,
        schema: generatedPageSchema,
        schemaName: "generated_page",
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        metadata: { ...options.metadata, prompt: PROMPT_VERSION },
      });
    } catch (error) {
      // Tokens spent on a failed call (e.g. cut off) are still billed.
      if (isAiProviderError(error) && error.usage) await addUsage(index, options.model, error.usage);
      throw error;
    }
    await addUsage(index, result.model, result.usage);

    const { page, report } = validateGeneratedPage(result.data, brief);
    lastReport = report;
    if (report.errors.length === 0) {
      return {
        page,
        markdown: toMarkdown(page),
        report,
        model: result.model,
        promptVersion: PROMPT_VERSION,
        calls: index,
        usage: total,
        costUsd,
      };
    }
    feedback = buildRetryFeedback(report.errors.map((e) => e.message));
  }

  throw new ContentValidationError(lastReport!);
}
