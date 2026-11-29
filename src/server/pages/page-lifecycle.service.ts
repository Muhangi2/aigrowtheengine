import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { PageStatus } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { PAGE_STATUS_LABELS, nextStatus, type PageTransition } from "@/lib/pages/lifecycle";
import { requestChangesSchema, versionActionSchema } from "@/lib/validation/page";
import { recordAuditEvent, recordSystemAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { evaluateVersionQuality } from "@/server/quality/quality.service";

/**
 * The only place page status changes. Every change:
 *   - locks the page row, so concurrent actions are applied one at a time
 *   - checks the transition against the lifecycle table
 *   - for review actions, checks the version the user acted on is still the
 *     current one, so nobody approves something other than what they saw
 */

type LockedPage = {
  id: string;
  organization_id: string;
  status: PageStatus;
  current_version_id: string | null;
};

/** Loads and locks a page for the rest of the transaction. */
export async function lockPage(tx: Prisma.TransactionClient, organizationId: string, pageId: string): Promise<LockedPage> {
  const rows = await tx.$queryRaw<LockedPage[]>`
    SELECT id, organization_id, status, current_version_id
    FROM pages
    WHERE id = ${pageId}::uuid AND organization_id = ${organizationId}::uuid
    FOR UPDATE
  `;
  if (!rows[0]) throw new NotFoundError("Page");
  return rows[0];
}

export function assertTransition(status: PageStatus, transition: PageTransition): PageStatus {
  const to = nextStatus(status, transition);
  if (!to) {
    const verb: Record<PageTransition, string> = {
      submit: "submitted for approval",
      approve: "approved",
      request_changes: "sent back for changes",
      edit: "edited",
      start_generation: "regenerated",
      finish_generation: "marked as generated",
      fail_generation: "marked as failed",
      start_publishing: "published",
      finish_publishing: "marked as published",
      finish_draft_sync: "marked as synced",
      fail_publishing: "marked as failed",
    };
    throw new ConflictError(`A page that is ${PAGE_STATUS_LABELS[status].toLowerCase()} can't be ${verb[transition]}`);
  }
  return to;
}

/** The version a user acted on must be the page's current version. */
/**
 * Cheap checks before running the quality checks: the page exists in this
 * organisation, the transition is allowed and the version is current. They
 * are repeated under the row lock in the transaction.
 */
async function preflight(organizationId: string, pageId: string, versionId: string, transition: PageTransition) {
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const page = await getDb().page.findFirst({
    where: { id: pageId, organizationId },
    select: { id: true, status: true, currentVersionId: true },
  });
  if (!page) throw new NotFoundError("Page");
  assertTransition(page.status, transition);
  if (page.currentVersionId !== versionId) {
    throw new ConflictError("This page has a newer version. Reload to review the latest one.");
  }
}

function assertCurrentVersion(page: LockedPage, versionId: string) {
  if (page.current_version_id !== versionId) {
    throw new ConflictError("This page has a newer version. Reload to review the latest one.");
  }
}

/**
 * Runs the quality checks fresh for the version (other pages may have
 * changed since it was saved) and refuses if any check fails.
 */
async function assertQualityGate(organizationId: string, versionId: string, action: "submitted" | "approved") {
  const report = await evaluateVersionQuality(organizationId, versionId);
  if (report.status === "blocked") {
    const labels = report.failed.map((c) => c.label.toLowerCase()).join(", ");
    throw new ConflictError(`This version can't be ${action} until its failed quality checks are fixed: ${labels}.`, {
      details: { failed: report.failed.map((c) => c.id) },
    });
  }
  return report;
}

// --- review actions (people) ---------------------------------------------------

/** Editor submits the current version for approval. */
export async function submitPageForApproval(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:submit");
  const { versionId } = versionActionSchema.parse(input);
  await preflight(ctx.organizationId, pageId, versionId, "submit");
  await assertQualityGate(ctx.organizationId, versionId, "submitted");

  return getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, ctx.organizationId, pageId);
    const to = assertTransition(page.status, "submit");
    assertCurrentVersion(page, versionId);

    const updated = await tx.page.update({
      where: { id: page.id },
      data: { status: to, statusChangedAt: new Date(), reviewNote: null, statusMessage: null },
    });
    await recordAuditEvent(
      ctx,
      { action: "page.submitted", entityType: "page", entityId: page.id, metadata: { versionId, from: page.status } },
      tx,
    );
    return updated;
  });
}

/** Reviewer approves the exact version they reviewed. */
export async function approvePage(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:approve");
  const { versionId } = versionActionSchema.parse(input);
  await preflight(ctx.organizationId, pageId, versionId, "approve");
  const report = await assertQualityGate(ctx.organizationId, versionId, "approved");

  return getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, ctx.organizationId, pageId);
    const to = assertTransition(page.status, "approve");
    assertCurrentVersion(page, versionId);

    const version = await tx.pageVersion.findUniqueOrThrow({ where: { id: versionId }, select: { versionNumber: true } });
    const updated = await tx.page.update({
      where: { id: page.id },
      data: {
        status: to,
        statusChangedAt: new Date(),
        approvedVersionId: versionId,
        approvedById: ctx.userId,
        approvedAt: new Date(),
        reviewNote: null,
      },
    });
    await recordAuditEvent(
      ctx,
      {
        action: "page.approved",
        entityType: "page",
        entityId: page.id,
        // Record what the reviewer approved against, including outstanding warnings.
        metadata: { versionId, versionNumber: version.versionNumber, qualityStatus: report.status, qualityWarnings: report.warnings.map((w) => w.id) },
      },
      tx,
    );
    return updated;
  });
}

/** Reviewer sends the page back to draft with a note. */
export async function requestPageChanges(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:approve");
  const { versionId, note } = requestChangesSchema.parse(input);

  return getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, ctx.organizationId, pageId);
    const to = assertTransition(page.status, "request_changes");
    assertCurrentVersion(page, versionId);

    const updated = await tx.page.update({
      where: { id: page.id },
      data: { status: to, statusChangedAt: new Date(), reviewNote: note },
    });
    await recordAuditEvent(
      ctx,
      { action: "page.changes_requested", entityType: "page", entityId: page.id, metadata: { versionId, note } },
      tx,
    );
    return updated;
  });
}

// --- background job transitions (system) ----------------------------------------

/**
 * Marks a page as being generated. Idempotent for retries (already
 * GENERATING is fine); refuses if a publish is in progress.
 */
export async function markPageGenerating(organizationId: string, pageId: string, workflowRunId: string) {
  await getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, organizationId, pageId);
    if (page.status === "GENERATING") return;
    const to = assertTransition(page.status, "start_generation");
    await tx.page.update({ where: { id: page.id }, data: { status: to, statusChangedAt: new Date(), statusMessage: null } });
    await recordSystemAuditEvent(
      organizationId,
      { action: "page.generation_started", entityType: "page", entityId: page.id, metadata: { workflowRunId, from: page.status } },
      tx,
    );
  });
}

/** Generation finished: the new version is a draft for review. Idempotent. */
export async function markPageGenerated(organizationId: string, pageId: string, info: { workflowRunId: string; versionId: string }) {
  await getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, organizationId, pageId);
    if (page.status !== "GENERATING") return;
    const to = assertTransition(page.status, "finish_generation");
    await tx.page.update({ where: { id: page.id }, data: { status: to, statusChangedAt: new Date() } });
    await recordSystemAuditEvent(
      organizationId,
      { action: "page.generated", entityType: "page", entityId: page.id, metadata: info },
      tx,
    );
  });
}

/** Generation failed after all retries. Only applies if the page is still generating. */
export async function markPageGenerationFailed(organizationId: string, pageId: string, message: string) {
  return getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, organizationId, pageId);
    if (page.status !== "GENERATING") return false;
    const to = assertTransition(page.status, "fail_generation");
    await tx.page.update({
      where: { id: page.id },
      data: { status: to, statusChangedAt: new Date(), statusMessage: message.slice(0, 1000) },
    });
    await recordSystemAuditEvent(
      organizationId,
      { action: "page.generation_failed", entityType: "page", entityId: page.id, metadata: { message } },
      tx,
    );
    return true;
  });
}

/**
 * Safety net (scheduled): pages left GENERATING with no generation job still
 * queued or running for them are marked FAILED, so they can be edited again.
 */
export async function failStuckGeneratingPages() {
  const result = await getDb().$executeRaw`
    UPDATE pages p
    SET status = 'FAILED', status_changed_at = now(), status_message = 'Generation stopped unexpectedly. Try again.'
    WHERE p.status = 'GENERATING'
      AND NOT EXISTS (
        SELECT 1 FROM workflow_runs r
        WHERE r.page_id = p.id AND r.type = 'CONTENT_GENERATION' AND r.status IN ('QUEUED', 'RUNNING')
      )
  `;
  return result;
}

/** Publishing failed after all retries. Only applies while the page is publishing. */
export async function markPagePublishFailed(organizationId: string, pageId: string, message: string) {
  return getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, organizationId, pageId);
    if (page.status !== "PUBLISHING") return false;
    const to = assertTransition(page.status, "fail_publishing");
    await tx.page.update({
      where: { id: page.id },
      data: { status: to, statusChangedAt: new Date(), statusMessage: message.slice(0, 1000) },
    });
    await recordSystemAuditEvent(
      organizationId,
      { action: "page.publish_failed", entityType: "page", entityId: page.id, metadata: { message } },
      tx,
    );
    return true;
  });
}

/** Safety net (scheduled): pages left PUBLISHING with no publish job queued or running. */
export async function failStuckPublishingPages() {
  return getDb().$executeRaw`
    UPDATE pages p
    SET status = 'FAILED', status_changed_at = now(), status_message = 'Publishing stopped unexpectedly. Try again.'
    WHERE p.status = 'PUBLISHING'
      AND NOT EXISTS (
        SELECT 1 FROM workflow_runs r
        WHERE r.page_id = p.id AND r.type = 'PAGE_PUBLISH' AND r.status IN ('QUEUED', 'RUNNING')
      )
  `;
}
