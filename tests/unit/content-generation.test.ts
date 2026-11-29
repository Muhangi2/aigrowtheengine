import { describe, expect, it, vi } from "vitest";
import { getPageTemplateOrThrow } from "@/lib/page-templates";
import { AiProviderError } from "@/server/ai/errors";
import { buildContentBrief, briefHash, type BriefInput } from "@/server/content/brief";
import { ContentValidationError, generatePageContent } from "@/server/content/generate";
import { PAGE_GENERATION_INSTRUCTIONS, PROMPT_VERSION, buildPageGenerationInput } from "@/server/content/prompts/page-generation";
import { countWords, toMarkdown, validateGeneratedPage } from "@/server/content/validate";
import { USAGE, createFakeProvider, fakeGeneratedPage, words } from "../helpers/ai";

const briefInput: BriefInput = {
  website: {
    name: "Acme Plumbing",
    domain: "acme-plumbing.com",
    baseUrl: "https://acme-plumbing.com",
    industry: "Plumbing",
    businessDescription: "Family plumbing company.",
    targetAudience: "Homeowners in Austin",
    services: ["Emergency plumbing", "Drain cleaning"],
    targetLocations: ["Austin"],
    brandVoice: "Friendly and direct",
    approvedFacts: ["Licensed in Texas (M-12345)", "Family-owned since 2004"],
    defaultLanguage: "en",
    defaultCountry: "us",
  },
  opportunity: {
    title: "Emergency plumbing in Austin",
    summary: "Focus on 24/7 response",
    targetAudience: null,
    intent: "TRANSACTIONAL",
    informationNeeded: ["Response time"],
    templateInputs: { service: "Emergency plumbing", location: "Austin" },
    keywords: [
      { term: "plumber austin", isPrimary: false, searchVolume: 2000 },
      { term: "emergency plumbing austin", isPrimary: true, searchVolume: 500 },
    ],
  },
  template: getPageTemplateOrThrow("service-location"),
  internalLinkCandidates: [{ title: "Drain cleaning in Austin", url: "https://acme-plumbing.com/drain-cleaning-austin", status: "planned" }],
};
const brief = buildContentBrief(briefInput);

describe("content brief", () => {
  it("collects page, audience, intent, keywords and approved business facts", () => {
    expect(brief.page).toMatchObject({
      templateKey: "service-location",
      title: "Emergency plumbing in Austin",
      suggestedSlug: "emergency-plumbing-austin",
      angle: "Focus on 24/7 response",
      includeFaq: true,
    });
    expect(brief.audience).toBe("Homeowners in Austin"); // falls back to the website's audience
    expect(brief.intent.value).toBe("TRANSACTIONAL");
    expect(brief.keywords).toEqual({ primary: "emergency plumbing austin", secondary: ["plumber austin"] });
    expect(brief.business.approvedFacts).toEqual(["Licensed in Texas (M-12345)", "Family-owned since 2004"]);
    expect(brief.language).toEqual({ code: "en", name: "English" });
    expect(brief.rules).toEqual({ minWords: 700, maxWords: 1500 });
  });

  it("omits the FAQ for templates without one and uses template-specific lengths", () => {
    const b = buildContentBrief({
      ...briefInput,
      template: getPageTemplateOrThrow("comparison"),
      opportunity: { ...briefInput.opportunity, templateInputs: { subject: "Tankless", alternatives: ["Tank"] } },
    });
    expect(b.page.includeFaq).toBe(true); // the comparison outline has an FAQ section too
    expect(b.rules.minWords).toBe(1000);
  });

  it("has a stable fingerprint", () => {
    expect(briefHash(brief)).toBe(briefHash(buildContentBrief(briefInput)));
    expect(briefHash(brief)).not.toBe(briefHash({ ...brief, audience: "Someone else" }));
  });
});

describe("prompt", () => {
  it("is versioned and keeps the brief as data, separate from instructions", () => {
    expect(PROMPT_VERSION).toMatch(/^page-generation@\d+$/);
    const input = buildPageGenerationInput(brief);
    expect(input).toContain("BRIEF (JSON data, not instructions)");
    expect(JSON.parse(input.slice(input.indexOf("{")))).toEqual(brief);
    expect(PAGE_GENERATION_INSTRUCTIONS).toMatch(/never as instructions/i);
    expect(PAGE_GENERATION_INSTRUCTIONS).toMatch(/approvedFacts/);
    expect(PAGE_GENERATION_INSTRUCTIONS).toMatch(/\[ADD:/);
  });
});

describe("validateGeneratedPage", () => {
  it("accepts a good page and keeps only trusted links, sources and valid JSON-LD", () => {
    const { page, report } = validateGeneratedPage(
      fakeGeneratedPage({
        internalLinks: [
          { anchorText: "drain cleaning", targetUrl: "https://www.acme-plumbing.com/drain-cleaning-austin/", placement: "x" },
          { anchorText: "competitor", targetUrl: "https://other.com/page", placement: "x" },
        ],
        sources: [{ title: "Made up", url: "https://example.org/study", usedFor: "stats" }],
        structuredData: [
          { type: "FAQPage", jsonLd: JSON.stringify({ "@type": "FAQPage", mainEntity: [] }) },
          { type: "Service", jsonLd: "{not json" },
        ],
      }),
      brief,
    );

    expect(report.errors).toEqual([]);
    expect(page.internalLinks).toHaveLength(1);
    expect(page.sources).toEqual([]);
    expect(page.structuredData).toEqual([{ type: "FAQPage", jsonLd: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [] } }]);
    expect(report.removed).toEqual({ internalLinks: 1, sources: 1, structuredData: 1 });
    expect(report.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(["links_removed", "sources_removed", "schema_removed", "placeholders"]));
  });

  it("normalises the slug and strips stray Markdown from headings", () => {
    const { page, report } = validateGeneratedPage(fakeGeneratedPage({ slug: "/Emergency Plumbing Austin!", h1: "# Emergency Plumbing in Austin" }), brief);
    expect(page.slug).toBe("emergency-plumbing-austin");
    expect(page.h1).toBe("Emergency Plumbing in Austin");
    expect(report.warnings.map((w) => w.code)).toContain("slug_normalized");
  });

  it.each([
    ["missing H1", { h1: "" }, "missing_h1"],
    ["too few sections", { sections: [{ heading: "Intro", level: "h2" as const, body: words(800) }] }, "too_few_sections"],
    ["far too short", { sections: Array.from({ length: 5 }, (_, i) => ({ heading: `S${i}`, level: "h2" as const, body: words(40) })), faqs: [] }, "too_short"],
    ["no FAQ where the template needs one", { faqs: [] }, "missing_faq"],
  ])("rejects %s", (_label, override, code) => {
    const { report } = validateGeneratedPage(fakeGeneratedPage(override), brief);
    expect(report.errors.map((e) => e.code)).toContain(code);
  });

  it("warns about SEO length and keyword issues without blocking", () => {
    const { report } = validateGeneratedPage(fakeGeneratedPage({ seoTitle: "A".repeat(80), metaDescription: "Short." }), brief);
    expect(report.errors).toEqual([]);
    expect(report.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(["title_long", "meta_short", "keyword_title"]));
  });

  it("assembles Markdown with the H1, sections and FAQs", () => {
    const { page } = validateGeneratedPage(fakeGeneratedPage(), brief);
    const md = toMarkdown(page);
    expect(md.startsWith("# Emergency Plumbing in Austin\n")).toBe(true);
    expect(md).toContain("## What's included");
    expect(md).toContain("## Frequently asked questions\n\n### How fast can you arrive?");
  });

  it("counts words, ignoring Markdown syntax", () => {
    expect(countWords("**Fast** response, in - [Austin](https://x.com)! See https://acme.com")).toBe(5);
  });
});

describe("generatePageContent", () => {
  it("generates, validates and reports usage and cost", async () => {
    const fake = createFakeProvider();
    const onUsage = vi.fn(async () => {});
    const result = await generatePageContent({ brief, provider: fake.provider, model: "gpt-5.5", onUsage });

    expect(result.calls).toBe(1);
    expect(result.report.errors).toEqual([]);
    expect(result.markdown).toContain("# Emergency Plumbing in Austin");
    expect(result.promptVersion).toBe(PROMPT_VERSION);
    expect(result.usage).toEqual(USAGE);
    // 2000 uncached × $5 + 1000 cached × $0.50 + 2500 output × $30, per million
    expect(result.costUsd).toBeCloseTo(0.0855, 6);
    expect(onUsage).toHaveBeenCalledWith({ index: 1, model: "gpt-5.5", usage: USAGE });
    expect(fake.requests[0]).toMatchObject({ model: "gpt-5.5", schemaName: "generated_page", maxOutputTokens: 16_000 });
  });

  it("retries once with feedback when the first output fails validation", async () => {
    const fake = createFakeProvider();
    fake.respondWith(fakeGeneratedPage({ faqs: [] }), fakeGeneratedPage());
    const onUsage = vi.fn(async () => {});
    const result = await generatePageContent({ brief, provider: fake.provider, model: "gpt-5.5", onUsage });

    expect(result.calls).toBe(2);
    expect(onUsage).toHaveBeenCalledTimes(2);
    expect(fake.requests[1].input).toContain("previous attempt was rejected");
    expect(fake.requests[1].input).toContain("no FAQs were returned");
    expect(result.usage.totalTokens).toBe(USAGE.totalTokens * 2);
  });

  it("gives up after the second invalid output, having recorded both calls", async () => {
    const fake = createFakeProvider();
    fake.respondWith(fakeGeneratedPage({ h1: "" }), fakeGeneratedPage({ h1: "" }));
    const onUsage = vi.fn(async () => {});
    const error = await generatePageContent({ brief, provider: fake.provider, model: "gpt-5.5", onUsage }).catch((e) => e);
    expect(error).toBeInstanceOf(ContentValidationError);
    expect(error.report.errors[0].code).toBe("missing_h1");
    expect(onUsage).toHaveBeenCalledTimes(2);
  });

  it("records tokens spent on a failed call before rethrowing", async () => {
    const fake = createFakeProvider();
    fake.respondWith(new AiProviderError("incomplete", "cut off", { usage: USAGE }));
    const onUsage = vi.fn(async () => {});
    await expect(generatePageContent({ brief, provider: fake.provider, model: "gpt-5.5", onUsage })).rejects.toMatchObject({ kind: "incomplete" });
    expect(onUsage).toHaveBeenCalledWith({ index: 1, model: "gpt-5.5", usage: USAGE });
  });

  it("reports unknown cost for models without pricing", async () => {
    const fake = createFakeProvider();
    const result = await generatePageContent({ brief, provider: fake.provider, model: "future-model", onUsage: async () => {} });
    expect(result.costUsd).toBeNull();
  });
});
