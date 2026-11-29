import { z } from "zod";

/**
 * What the model must return. Written for OpenAI strict structured outputs:
 * every field is required (use empty arrays for "none"), no open-ended
 * objects (JSON-LD comes back as a string and is parsed afterwards), and
 * length limits are guidance in the descriptions. Hard rules are checked
 * after generation in validate.ts, where we can give useful feedback.
 */
export const generatedPageSchema = z.object({
  seoTitle: z.string().describe("Title tag. Aim for 50–60 characters; include the primary keyword near the start."),
  metaDescription: z.string().describe("Meta description. 140–160 characters; includes the primary keyword and a reason to click."),
  slug: z.string().describe("URL slug: lowercase words separated by hyphens, no leading slash, ideally under 60 characters."),
  h1: z.string().describe("The page's single H1 heading."),
  sections: z
    .array(
      z.object({
        heading: z.string().describe("Section heading text, without # characters."),
        level: z.enum(["h2", "h3"]),
        body: z.string().describe("Section content in Markdown (paragraphs, lists, bold). No headings inside."),
      }),
    )
    .describe("The page body in order, following the brief's outline."),
  faqs: z
    .array(z.object({ question: z.string(), answer: z.string() }))
    .describe("FAQ entries. Empty array if the page type doesn't call for an FAQ."),
  internalLinks: z
    .array(
      z.object({
        anchorText: z.string(),
        targetUrl: z.string().describe("Must be one of the URLs listed in the brief's internal link candidates."),
        placement: z.string().describe("Which section the link belongs in."),
      }),
    )
    .describe("Suggested internal links. Only use URLs from the brief; empty array if none fit."),
  structuredData: z
    .array(
      z.object({
        type: z.enum(["FAQPage", "Service", "LocalBusiness", "Product", "Article", "BreadcrumbList"]),
        jsonLd: z.string().describe("A complete JSON-LD object as a JSON string, using only facts from the brief."),
      }),
    )
    .describe("Schema.org structured data where applicable. Empty array if none applies."),
  sources: z
    .array(z.object({ title: z.string(), url: z.string(), usedFor: z.string() }))
    .describe("Research sources used. Only sources listed in the brief; never invent URLs. Empty array if none."),
  missingInformation: z
    .array(z.string())
    .describe("Facts the page needs that weren't in the brief. Each one is also marked in the content as [ADD: …]."),
});

export type GeneratedPage = z.infer<typeof generatedPageSchema>;
