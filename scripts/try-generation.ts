/**
 * Generates one sample page with the real AI provider, without touching the
 * database. Use it to check your OPENAI_API_KEY and model, and to see the
 * output and cost before generating client pages.
 *
 *   npm run content:try            (uses OPENAI_MODEL, default gpt-5.5)
 *
 * Costs one or two API calls (roughly $0.05–$0.20 with gpt-5.5).
 */
import "dotenv/config";
import { getPageTemplateOrThrow } from "@/lib/page-templates";
import { getAiProvider, getDefaultModel } from "@/server/ai/provider";
import { buildContentBrief } from "@/server/content/brief";
import { generatePageContent } from "@/server/content/generate";

async function main() {
  const brief = buildContentBrief({
    website: {
      name: "Sample Plumbing Co.",
      domain: "sampleplumbing.example",
      baseUrl: "https://sampleplumbing.example",
      industry: "Residential plumbing",
      businessDescription: "A family-run plumbing company serving homeowners with repairs, installations and emergencies.",
      targetAudience: "Homeowners dealing with an urgent plumbing problem",
      services: ["Emergency plumbing", "Drain cleaning", "Water heater repair"],
      targetLocations: ["Austin, TX"],
      brandVoice: "Calm, reassuring and plain-spoken. No jargon, no hype.",
      approvedFacts: ["Family-owned since 2004", "Licensed in Texas"],
      defaultLanguage: "en",
      defaultCountry: "us",
    },
    opportunity: {
      title: "Emergency plumbing in Austin, TX",
      summary: "Reassure people with an urgent leak and make calling the obvious next step.",
      targetAudience: null,
      intent: "TRANSACTIONAL",
      informationNeeded: ["Typical response time", "Call-out fee"],
      templateInputs: { service: "Emergency plumbing", location: "Austin, TX" },
      keywords: [
        { term: "emergency plumber austin", isPrimary: true, searchVolume: 1300 },
        { term: "24 hour plumber austin", isPrimary: false, searchVolume: 480 },
      ],
    },
    template: getPageTemplateOrThrow("service-location"),
    internalLinkCandidates: [{ title: "Drain cleaning in Austin", url: "https://sampleplumbing.example/drain-cleaning-austin-tx", status: "planned" }],
  });

  const model = getDefaultModel();
  console.log(`Generating a sample page with ${model}…`);
  const started = Date.now();
  const result = await generatePageContent({
    brief,
    provider: getAiProvider(),
    model,
    metadata: { purpose: "sample" },
    onUsage: async ({ index, usage }) => console.log(`  call ${index}: ${usage.inputTokens} in / ${usage.outputTokens} out tokens`),
  });

  console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s, ${result.calls} call(s).`);
  console.log(`SEO title (${result.page.seoTitle.length}): ${result.page.seoTitle}`);
  console.log(`Meta (${result.page.metaDescription.length}): ${result.page.metaDescription}`);
  console.log(`Slug: /${result.page.slug}   Words: ~${result.report.wordCount}`);
  console.log(`Sections: ${result.page.sections.map((s) => s.heading).join(" | ")}`);
  console.log(`FAQs: ${result.page.faqs.length}   Internal links: ${result.page.internalLinks.length}   JSON-LD: ${result.page.structuredData.map((s) => s.type).join(", ") || "none"}`);
  console.log(`Missing information: ${result.page.missingInformation.join("; ") || "none"}`);
  console.log(`Warnings: ${result.report.warnings.map((w) => w.message).join(" ") || "none"}`);
  console.log(`Estimated cost: ${result.costUsd === null ? "unknown (model not in pricing table)" : `$${result.costUsd.toFixed(4)}`}`);
  console.log(`\n${result.markdown.slice(0, 1500)}${result.markdown.length > 1500 ? "\n…" : ""}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exit(1);
});
