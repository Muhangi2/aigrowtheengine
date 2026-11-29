import {
  checkBusinessInformation,
  checkCanonical,
  checkClaims,
  checkDuplicates,
  checkHeadings,
  checkInternalLinks,
  checkJsonLd,
  checkMetaDescription,
  checkRequiredFields,
  checkResearchReferences,
  checkSeoTitle,
  checkSlug,
} from "./checks";
import { QUALITY_CHECKS_VERSION, type QualityCheck, type QualityInput, type QualityReport, type ReviewStatus } from "./types";

export type { QualityCheck, QualityInput, QualityReport, ReviewStatus } from "./types";
export { canonicalUrlFor } from "./checks";

const CHECKS = [
  checkRequiredFields,
  checkSeoTitle,
  checkMetaDescription,
  checkSlug,
  checkHeadings,
  checkCanonical,
  checkJsonLd,
  checkBusinessInformation,
  checkDuplicates,
  checkInternalLinks,
  checkClaims,
  checkResearchReferences,
];

export const QUALITY_DISCLAIMER =
  "These automated checks catch common, detectable problems. Passing them doesn't mean the content is accurate, " +
  "original or right for the client: a person must review and approve every page before it's published.";

/** Runs every check. Pure and deterministic, apart from the timestamp. */
export function runQualityChecks(input: QualityInput, now = new Date()): QualityReport {
  const results: QualityCheck[] = CHECKS.map((run) => {
    try {
      return run(input);
    } catch (error) {
      // A bug in one check must never hide problems or block silently.
      return {
        id: run.name,
        category: "technical",
        label: run.name,
        status: "warn",
        message: `This check couldn't run: ${error instanceof Error ? error.message : String(error)}`,
      } satisfies QualityCheck;
    }
  });

  const failed = results.filter((c) => c.status === "fail");
  const warnings = results.filter((c) => c.status === "warn");
  const passed = results.filter((c) => c.status === "pass");
  const status: ReviewStatus = failed.length ? "blocked" : warnings.length ? "needs_attention" : "ready_for_review";

  return {
    checksVersion: QUALITY_CHECKS_VERSION,
    generatedAt: now.toISOString(),
    status,
    humanReviewRequired: true,
    summary: { passed: passed.length, warnings: warnings.length, failed: failed.length },
    failed,
    warnings,
    passed,
    // Failures first, then warnings.
    suggestions: [...new Set([...failed, ...warnings].map((c) => c.suggestion).filter((s): s is string => Boolean(s)))],
    disclaimer: QUALITY_DISCLAIMER,
  };
}

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  ready_for_review: "Ready for review",
  needs_attention: "Needs attention",
  blocked: "Blocked",
};
