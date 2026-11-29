import { z } from "zod";

/**
 * Shape of PageVersion.outline for AI-generated versions. Written by the
 * generation workflow; read (defensively) by the page view.
 */
export const storedGenerationSchema = z.object({
  /** "generated-page" for AI output; "page-document" once edited by a person. */
  kind: z.enum(["generated-page", "page-document"]),
  sections: z.array(z.object({ heading: z.string(), level: z.enum(["h2", "h3"]), body: z.string() })),
  faqs: z.array(z.object({ question: z.string(), answer: z.string() })),
  internalLinks: z.array(z.object({ anchorText: z.string(), targetUrl: z.string(), placement: z.string() })),
  structuredData: z.array(z.object({ type: z.string(), jsonLd: z.record(z.string(), z.unknown()) })),
  sources: z.array(z.object({ title: z.string(), url: z.string(), usedFor: z.string() })),
  missingInformation: z.array(z.string()),
  validation: z.object({
    errors: z.array(z.object({ code: z.string(), message: z.string() })),
    warnings: z.array(z.object({ code: z.string(), message: z.string() })),
    wordCount: z.number(),
    removed: z.object({ internalLinks: z.number(), sources: z.number(), structuredData: z.number() }),
  }),
  /** Provenance of the AI generation this version descends from, if any. */
  generation: z
    .object({
    model: z.string(),
    promptVersion: z.string(),
    calls: z.number(),
    usage: z.object({
      inputTokens: z.number(),
      cachedInputTokens: z.number(),
      outputTokens: z.number(),
      reasoningTokens: z.number(),
      totalTokens: z.number(),
    }),
    costUsd: z.number().nullable(),
    briefHash: z.string(),
    opportunityId: z.string(),
  })
    .nullable(),
  /** Present on versions saved from the editor. */
  edit: z.object({ baseVersionNumber: z.number(), editedById: z.string() }).optional(),
});

export type StoredGeneration = z.infer<typeof storedGenerationSchema>;

export function readStoredGeneration(outline: unknown): StoredGeneration | null {
  const parsed = storedGenerationSchema.safeParse(outline);
  return parsed.success ? parsed.data : null;
}
