import { countWords, documentToMarkdown } from "@/lib/pages/document";
import { slugify } from "@/lib/slug";

export { countWords };
import type { ContentBrief } from "./brief";
import type { GeneratedPage } from "./output-schema";

/**
 * Checks and tidies a generated page after the schema has been enforced.
 *
 *   errors    the output isn't usable; generation is retried with feedback
 *   warnings  saved with the version for the editor to review
 *
 * Unsafe parts are removed rather than trusted: internal links outside the
 * candidate list, sources not in the brief, and invalid JSON-LD.
 */

export type ValidationIssue = { code: string; message: string };

export type ValidationReport = {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  wordCount: number;
  removed: { internalLinks: number; sources: number; structuredData: number };
};

export type CleanGeneratedPage = Omit<GeneratedPage, "structuredData"> & {
  structuredData: { type: GeneratedPage["structuredData"][number]["type"]; jsonLd: Record<string, unknown> }[];
};

const PLACEHOLDER = /\[ADD:[^\]]*\]/g;


export function validateGeneratedPage(
  output: GeneratedPage,
  brief: ContentBrief,
): { page: CleanGeneratedPage; report: ValidationReport } {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const error = (code: string, message: string) => errors.push({ code, message });
  const warn = (code: string, message: string) => warnings.push({ code, message });

  const trim = (s: string) => s.trim().replace(/\s+/g, " ");
  const seoTitle = trim(output.seoTitle);
  const metaDescription = trim(output.metaDescription);
  const h1 = trim(output.h1).replace(/^#+\s*/, "");
  const slug = slugify(output.slug || brief.page.suggestedSlug || h1, 80);

  const sections = output.sections
    .map((s) => ({ ...s, heading: trim(s.heading).replace(/^#+\s*/, ""), body: s.body.trim() }))
    .filter((s) => s.heading && s.body);
  const faqs = output.faqs
    .map((f) => ({ question: trim(f.question), answer: f.answer.trim() }))
    .filter((f) => f.question && f.answer);

  // --- blocking problems ----------------------------------------------------
  if (!h1) error("missing_h1", "The H1 is empty.");
  if (!seoTitle) error("missing_title", "The SEO title is empty.");
  if (!metaDescription) error("missing_meta", "The meta description is empty.");
  const minSections = Math.max(2, Math.min(4, brief.page.outline.length - 2));
  if (sections.length < minSections) {
    error("too_few_sections", `Only ${sections.length} sections; the outline needs at least ${minSections}.`);
  }
  const wordCount = countWords([...sections.map((s) => s.body), ...faqs.map((f) => f.answer)].join("\n"));
  if (wordCount < brief.rules.minWords * 0.6) {
    error("too_short", `About ${wordCount} words; the brief asks for at least ${brief.rules.minWords}.`);
  }
  if (brief.page.includeFaq && faqs.length === 0) {
    error("missing_faq", "The page type needs an FAQ section, but no FAQs were returned.");
  }

  // --- review warnings ---------------------------------------------------------
  if (seoTitle.length > 65) warn("title_long", `SEO title is ${seoTitle.length} characters (aim for 50–60).`);
  if (seoTitle.length > 0 && seoTitle.length < 30) warn("title_short", `SEO title is only ${seoTitle.length} characters.`);
  if (metaDescription.length > 170) warn("meta_long", `Meta description is ${metaDescription.length} characters (aim for 140–160).`);
  if (metaDescription.length > 0 && metaDescription.length < 110) warn("meta_short", `Meta description is only ${metaDescription.length} characters.`);
  if (wordCount >= brief.rules.minWords * 0.6 && wordCount < brief.rules.minWords) {
    warn("short", `About ${wordCount} words; the target is ${brief.rules.minWords}–${brief.rules.maxWords}.`);
  }
  if (wordCount > brief.rules.maxWords * 1.25) warn("long", `About ${wordCount} words; the target is at most ${brief.rules.maxWords}.`);
  if (slug !== output.slug) warn("slug_normalized", `The slug was normalised to "${slug}".`);

  const primary = brief.keywords.primary?.toLowerCase();
  if (primary) {
    const loosely = (text: string) => primary.split(" ").every((word) => text.toLowerCase().includes(word));
    if (!loosely(seoTitle)) warn("keyword_title", `The primary keyword "${brief.keywords.primary}" isn't in the SEO title.`);
    if (!loosely(h1)) warn("keyword_h1", `The primary keyword "${brief.keywords.primary}" isn't in the H1.`);
  }

  const allText = [h1, ...sections.map((s) => s.body), ...faqs.map((f) => f.answer)].join("\n");
  const placeholders = allText.match(PLACEHOLDER) ?? [];
  if (placeholders.length > 0) {
    warn("placeholders", `${placeholders.length} placeholder(s) need real information before publishing.`);
  }

  // --- remove anything we can't trust -----------------------------------------
  const allowedLinks = new Set(brief.internalLinkCandidates.map((c) => normalizeUrl(c.url)));
  const internalLinks = output.internalLinks.filter((l) => allowedLinks.has(normalizeUrl(l.targetUrl)));
  const removedLinks = output.internalLinks.length - internalLinks.length;
  if (removedLinks) warn("links_removed", `${removedLinks} internal link(s) pointed outside the site's known pages and were removed.`);

  const allowedSources = new Set(brief.sources.map((s) => normalizeUrl(s.url)));
  const sources = output.sources.filter((s) => allowedSources.has(normalizeUrl(s.url)));
  const removedSources = output.sources.length - sources.length;
  if (removedSources) warn("sources_removed", `${removedSources} source(s) weren't in the brief and were removed.`);

  const structuredData: CleanGeneratedPage["structuredData"] = [];
  let removedSchema = 0;
  for (const item of output.structuredData) {
    try {
      const parsed = JSON.parse(item.jsonLd);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !parsed["@type"]) throw new Error("not a JSON-LD object");
      structuredData.push({ type: item.type, jsonLd: { "@context": "https://schema.org", ...parsed } });
    } catch {
      removedSchema++;
    }
  }
  if (removedSchema) warn("schema_removed", `${removedSchema} structured data block(s) weren't valid JSON-LD and were removed.`);

  return {
    page: {
      seoTitle,
      metaDescription,
      slug,
      h1,
      sections,
      faqs,
      internalLinks,
      structuredData,
      sources,
      missingInformation: [...new Set(output.missingInformation.map(trim).filter(Boolean))],
    },
    report: {
      errors,
      warnings,
      wordCount,
      removed: { internalLinks: removedLinks, sources: removedSources, structuredData: removedSchema },
    },
  };
}

function normalizeUrl(url: string): string {
  return url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[#?].*$/, "").replace(/\/+$/, "");
}

/** Assembles the main content as Markdown: H1, sections, then FAQs. */
export function toMarkdown(page: CleanGeneratedPage): string {
  return documentToMarkdown(page);
}
