import { createHash } from "node:crypto";
import type { PageTemplateDefinition, TemplateInputs } from "@/lib/page-templates";
import { countryLabel, languageLabel } from "@/config/website-options";
import { INTENT_DESCRIPTIONS, INTENT_LABELS } from "@/lib/opportunities/status";
import type { SearchIntent } from "@/generated/prisma/enums";

/**
 * The structured content brief: everything the writer (human or AI) needs,
 * in one serialisable object. Built from database records by a pure
 * function, so it's easy to test and to store alongside the result.
 */
export type ContentBrief = {
  page: {
    templateKey: string;
    templateName: string;
    templateVersion: number;
    title: string;
    suggestedSlug: string;
    inputs: TemplateInputs;
    angle: string | null;
    outline: { heading: string; purpose: string }[];
    includeFaq: boolean;
  };
  audience: string | null;
  intent: { value: SearchIntent; label: string; description: string };
  keywords: { primary: string | null; secondary: string[] };
  business: {
    websiteName: string;
    domain: string;
    baseUrl: string;
    industry: string | null;
    description: string | null;
    services: string[];
    locations: string[];
    brandVoice: string | null;
    /** The only specific claims the content may make. */
    approvedFacts: string[];
  };
  language: { code: string; name: string };
  market: { code: string; name: string };
  /** Facts the opportunity says are needed, for the writer to check against approvedFacts. */
  informationNeeded: string[];
  internalLinkCandidates: { title: string; url: string; status: "published" | "planned" }[];
  sources: { title: string; url: string }[];
  rules: { minWords: number; maxWords: number };
};

export type BriefInput = {
  website: {
    name: string;
    domain: string;
    baseUrl: string;
    industry: string | null;
    businessDescription: string | null;
    targetAudience: string | null;
    services: string[];
    targetLocations: string[];
    brandVoice: string | null;
    approvedFacts: string[];
    defaultLanguage: string;
    defaultCountry: string;
  };
  opportunity: {
    title: string;
    summary: string | null;
    targetAudience: string | null;
    intent: SearchIntent;
    informationNeeded: string[];
    templateInputs: TemplateInputs;
    keywords: { term: string; isPrimary: boolean; searchVolume: number | null }[];
  };
  template: PageTemplateDefinition;
  internalLinkCandidates: ContentBrief["internalLinkCandidates"];
  sources?: ContentBrief["sources"];
};

/** Word-count targets per template. Unlisted templates use the default. */
const WORD_RANGES: Record<string, { minWords: number; maxWords: number }> = {
  "service-location": { minWords: 700, maxWords: 1500 },
  "use-case": { minWords: 800, maxWords: 1800 },
  comparison: { minWords: 1000, maxWords: 2200 },
};
const DEFAULT_WORDS = { minWords: 700, maxWords: 1800 };

export function buildContentBrief(input: BriefInput): ContentBrief {
  const { website, opportunity, template } = input;
  const parsed = template.inputSchema.safeParse(opportunity.templateInputs);
  const inputs = parsed.success ? (parsed.data as TemplateInputs) : opportunity.templateInputs;

  const sortedKeywords = [...opportunity.keywords].sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || (b.searchVolume ?? 0) - (a.searchVolume ?? 0),
  );
  const primary = sortedKeywords.find((k) => k.isPrimary)?.term ?? sortedKeywords[0]?.term ?? null;

  return {
    page: {
      templateKey: template.key,
      templateName: template.name,
      templateVersion: template.version,
      title: opportunity.title,
      suggestedSlug: parsed.success ? template.slug(parsed.data) : "",
      inputs,
      angle: opportunity.summary,
      outline: template.sections,
      includeFaq: template.sections.some((s) => /faq/i.test(s.heading)),
    },
    audience: opportunity.targetAudience ?? website.targetAudience,
    intent: {
      value: opportunity.intent,
      label: INTENT_LABELS[opportunity.intent],
      description: INTENT_DESCRIPTIONS[opportunity.intent],
    },
    keywords: {
      primary,
      secondary: sortedKeywords.map((k) => k.term).filter((t) => t !== primary).slice(0, 20),
    },
    business: {
      websiteName: website.name,
      domain: website.domain,
      baseUrl: website.baseUrl,
      industry: website.industry,
      description: website.businessDescription,
      services: website.services,
      locations: website.targetLocations,
      brandVoice: website.brandVoice,
      approvedFacts: website.approvedFacts,
    },
    language: { code: website.defaultLanguage, name: languageLabel(website.defaultLanguage) },
    market: { code: website.defaultCountry, name: countryLabel(website.defaultCountry) },
    informationNeeded: opportunity.informationNeeded,
    internalLinkCandidates: input.internalLinkCandidates.slice(0, 30),
    sources: input.sources ?? [],
    rules: WORD_RANGES[template.key] ?? DEFAULT_WORDS,
  };
}

/** Stable fingerprint of a brief, stored with the result for traceability. */
export function briefHash(brief: ContentBrief): string {
  return createHash("sha256").update(JSON.stringify(brief)).digest("hex").slice(0, 16);
}
