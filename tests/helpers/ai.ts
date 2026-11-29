import { vi } from "vitest";
import type { GeneratedPage } from "@/server/content/output-schema";
import type { AiProvider, StructuredRequest, StructuredResult, TokenUsage } from "@/server/ai/types";

/** Plausible filler text: `n` words. */
export function words(n: number, seed = "service"): string {
  const vocabulary = ["reliable", "local", seed, "team", "customers", "quality", "fast", "trusted", "experts", "help"];
  return Array.from({ length: n }, (_, i) => vocabulary[i % vocabulary.length]).join(" ") + ".";
}

/** A valid generated page that passes validation for a typical brief. */
export function fakeGeneratedPage(overrides: Partial<GeneratedPage> = {}): GeneratedPage {
  return {
    seoTitle: "Emergency Plumbing in Austin | Fast Local Plumbers",
    metaDescription:
      "Need emergency plumbing in Austin? Our local plumbers handle leaks, bursts and blockages fast. See what we cover and how to book a visit today.",
    slug: "emergency-plumbing-austin",
    h1: "Emergency Plumbing in Austin",
    sections: [
      { heading: "Introduction", level: "h2", body: words(160, "plumbing") },
      { heading: "What's included", level: "h2", body: words(180, "plumbing") },
      { heading: "Areas we serve", level: "h2", body: words(140, "austin") + " Response time: [ADD: typical response time]." },
      { heading: "Why choose us", level: "h2", body: words(150, "plumbing") },
      { heading: "Pricing", level: "h2", body: words(120, "pricing") },
    ],
    faqs: [
      { question: "How fast can you arrive?", answer: words(40) },
      { question: "Do you work weekends?", answer: words(40) },
    ],
    internalLinks: [{ anchorText: "drain cleaning in Austin", targetUrl: "https://acme-plumbing.com/drain-cleaning-austin", placement: "What's included" }],
    structuredData: [
      {
        type: "FAQPage",
        jsonLd: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: [{ "@type": "Question", name: "How fast can you arrive?" }],
        }),
      },
    ],
    sources: [],
    missingInformation: ["Typical response time"],
    ...overrides,
  };
}

export const USAGE: TokenUsage = { inputTokens: 3000, cachedInputTokens: 1000, outputTokens: 2500, reasoningTokens: 500, totalTokens: 5500 };

type Responder = (request: StructuredRequest<unknown>) => Promise<unknown> | unknown;

/**
 * A fake AI provider. Queue responses (data or errors) in order; each call
 * takes the next one. Requests are recorded for assertions.
 */
export function createFakeProvider() {
  const queue: (Responder | Error)[] = [];
  const requests: StructuredRequest<unknown>[] = [];
  const provider: AiProvider & { requests: typeof requests } = {
    name: "fake",
    requests,
    generateStructured: vi.fn(async <T,>(request: StructuredRequest<T>): Promise<StructuredResult<T>> => {
      requests.push(request as StructuredRequest<unknown>);
      const next = queue.shift() ?? (() => fakeGeneratedPage());
      if (next instanceof Error) throw next;
      const data = await next(request as StructuredRequest<unknown>);
      return { data: data as T, usage: USAGE, model: request.model, requestId: "req_test", responseId: "resp_test" };
    }) as AiProvider["generateStructured"],
  };
  return {
    provider,
    requests,
    respondWith: (...responses: (GeneratedPage | Error | Responder)[]) => {
      for (const r of responses) queue.push(r instanceof Error || typeof r === "function" ? r : () => r);
    },
    reset: () => {
      queue.length = 0;
      requests.length = 0;
      vi.mocked(provider.generateStructured).mockClear();
    },
  };
}
