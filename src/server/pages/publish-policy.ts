import "server-only";
import type { PageStatus, QualityStatus } from "@/generated/prisma/enums";
import { getServerEnv } from "@/lib/env";
import { ConflictError } from "@/lib/errors";

/**
 * Rules a page must meet before it can be published. The publishing
 * workflow (a later module) must call assertPublishable first.
 *
 * Human review is required by default: the current version must be the one
 * a person approved. REQUIRE_HUMAN_APPROVAL=false lifts only that rule;
 * a version with failing quality checks can never be published.
 */
export type PublishablePage = {
  status: PageStatus;
  currentVersionId: string | null;
  approvedVersionId: string | null;
  currentVersion: { qualityStatus: QualityStatus | null } | null;
};

export function publishBlockers(page: PublishablePage, requireHumanApproval = getServerEnv().REQUIRE_HUMAN_APPROVAL): string[] {
  const blockers: string[] = [];
  if (!page.currentVersionId || !page.currentVersion) blockers.push("The page has no content.");
  if (page.status === "GENERATING" || page.status === "PUBLISHING") blockers.push("A background job is working on the page.");

  if (requireHumanApproval) {
    // PUBLISHED: re-publishing the same approved version (e.g. to re-sync) is fine.
    if (!["APPROVED", "FAILED", "PUBLISHED"].includes(page.status)) blockers.push("The page hasn't been approved.");
    if (page.approvedVersionId !== page.currentVersionId) {
      blockers.push("The current version isn't the approved one. It must be reviewed and approved first.");
    }
  }

  const quality = page.currentVersion?.qualityStatus ?? null;
  if (quality === null) blockers.push("The quality checks haven't run on the current version.");
  if (quality === "BLOCKED") blockers.push("The current version fails quality checks.");
  return blockers;
}

export function assertPublishable(page: PublishablePage, requireHumanApproval?: boolean) {
  const blockers = publishBlockers(page, requireHumanApproval);
  if (blockers.length) throw new ConflictError(`This page can't be published yet: ${blockers.join(" ")}`);
}
