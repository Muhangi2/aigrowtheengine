import type { PageDocument } from "@/lib/pages/document";

/**
 * Deterministic quality checks. Every check is code: no AI judgement, no
 * scores from a model. The same input always gives the same report.
 *
 * A passing report means "no known problems found", not "good content".
 * People still review and approve every page.
 */

export const QUALITY_CHECKS_VERSION = 1;

export type CheckStatus = "pass" | "warn" | "fail";

export type QualityCategory =
  | "content"
  | "seo"
  | "structure"
  | "technical"
  | "business"
  | "originality"
  | "links"
  | "accuracy"
  | "research";

export type QualityCheck = {
  id: string;
  category: QualityCategory;
  label: string;
  status: CheckStatus;
  /** What was found. */
  message: string;
  /** How to fix it (failures and warnings). */
  suggestion?: string;
  /** Specific findings, e.g. the unsupported claims. */
  details?: string[];
};

export type ReviewStatus = "ready_for_review" | "needs_attention" | "blocked";

export type QualityReport = {
  checksVersion: number;
  generatedAt: string;
  /**
   * blocked          at least one check failed: can't be submitted or approved
   * needs_attention  warnings only: a reviewer should look at them
   * ready_for_review no problems found: still needs human review
   */
  status: ReviewStatus;
  humanReviewRequired: true;
  summary: { passed: number; warnings: number; failed: number };
  failed: QualityCheck[];
  warnings: QualityCheck[];
  passed: QualityCheck[];
  suggestions: string[];
  disclaimer: string;
};

/** Another page on the same website, for duplicate detection. */
export type ComparablePage = {
  pageId: string;
  title: string;
  slug: string | null;
  seoTitle: string | null;
  metaDescription: string | null;
  text: string;
  /** The page's own URL, and its canonical override (if any). */
  url?: string;
  canonicalUrl?: string | null;
};

export type QualityInput = {
  document: PageDocument;
  website: {
    name: string;
    baseUrl: string;
    domain: string;
    businessDescription: string | null;
    approvedFacts: string[];
  };
  page: {
    templateKey: string | null;
    templateInputs: Record<string, unknown> | null;
    primaryKeyword: string | null;
    minWords?: number;
    /** The page's own URL (live URL or base URL + slug). Defaults to base URL + slug. */
    url?: string;
    /** Canonical override: another URL this page defers to. Null/absent = self-canonical. */
    canonicalUrl?: string | null;
  };
  internalLinks: { anchorText: string; targetUrl: string }[];
  structuredData: { type: string; jsonLd: Record<string, unknown> }[];
  sources: { title: string; url: string }[];
  /** URLs known to exist (or be planned) on the site. */
  knownUrls: { url: string; title: string }[];
  /** Other pages on the same website (current versions). */
  otherPages: ComparablePage[];
};
