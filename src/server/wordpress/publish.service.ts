import "server-only";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { z } from "zod";
import type { PublishAction } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError, isAppError } from "@/lib/errors";
import { logger, serializeError } from "@/lib/logger";
import { publishRequestSchema } from "@/lib/validation/wordpress";
import { pagePublishRequested } from "@/inngest/events";
import { recordAuditEvent, recordSystemAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { assertTransition, lockPage, markPagePublishFailed } from "@/server/pages/page-lifecycle.service";
import { assertPublishable } from "@/server/pages/publish-policy";
import { loadPageSeoContext, pageStructuredData } from "@/server/seo/page-seo-context";
import { evaluateVersionQuality } from "@/server/quality/quality.service";
import { recordPagePublished } from "@/server/usage/usage.service";
import { enqueueWorkflow, toWorkflowRunDto } from "@/server/workflows/workflow-run.service";
import type { PostInput, WordPressPost, WordPressPostType } from "./client";
import { getWordPressClient, markCredentialProblem, touchCredential } from "./connection.service";
import { WordPressError, isWordPressError } from "./errors";
import { documentToWordPressHtml, hasPostMarker } from "./html";

/**
 * Publishing an approved page version to WordPress.
 *
 * Request (in the web request): checks the publish policy (approved current
 * version, quality checks not failing), moves the page to PUBLISHING (which
 * locks editing) and queues the page-publish workflow.
 *
 * Workflow: sends the content to WordPress and records the result. It's
 * retry-safe and never creates duplicate posts:
 *   - an existing post (page.externalId) is updated, not recreated
 *   - before creating, it looks for a post with the same slug that carries
 *     this page's marker (left by an earlier attempt whose response was
 *     lost) and adopts it
 *   - a post with that slug that we didn't create is never overwritten
 *   - the WordPress post ID is saved as soon as the post exists
 */

export type PublishMode = "draft" | "publish";

const CANONICAL_UNSUPPORTED =
  "This page points its canonical URL at another page, but the WordPress connection has no canonical field to send it to. " +
  "Install Yoast SEO or Rank Math with REST access to its fields and verify the connection again, or clear the canonical override.";

export async function requestPagePublish(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:publish");
  await enforceRateLimit(ctx, "content.publish");
  const { versionId, mode } = publishRequestSchema.parse(input);
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const db = getDb();

  const preview = await db.page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    select: { websiteId: true, currentVersionId: true, canonicalUrl: true },
  });
  if (!preview) throw new NotFoundError("Page");
  if (preview.currentVersionId !== versionId) throw new ConflictError("This page has a newer version. Reload to see it.");

  const credential = await db.integrationCredential.findFirst({
    where: { websiteId: preview.websiteId, organizationId: ctx.organizationId, provider: "WORDPRESS" },
    select: { status: true, config: true },
  });
  if (!credential) throw new ConflictError("Connect this website to WordPress first (on the website page).");
  if (preview.canonicalUrl && !(credential.config as { seoMeta?: { canonical?: string } }).seoMeta?.canonical) {
    throw new ConflictError(CANONICAL_UNSUPPORTED);
  }
  if (credential.status !== "ACTIVE") throw new ConflictError("The WordPress connection needs attention. Verify or reconnect it on the website page.");

  // Fresh checks: other pages may have changed since approval.
  await evaluateVersionQuality(ctx.organizationId, versionId);

  await db.$transaction(async (tx) => {
    const locked = await lockPage(tx, ctx.organizationId, pageId);
    const page = await tx.page.findUniqueOrThrow({
      where: { id: locked.id },
      select: {
        status: true,
        currentVersionId: true,
        approvedVersionId: true,
        externalStatus: true,
        currentVersion: { select: { qualityStatus: true } },
      },
    });
    if (page.currentVersionId !== versionId) throw new ConflictError("This page has a newer version. Reload to see it.");
    assertPublishable(page);
    if (mode === "draft" && page.externalStatus === "publish") {
      throw new ConflictError("This page is live on WordPress. Sending it as a draft would take it offline; publish the update instead.");
    }
    const to = assertTransition(page.status, "start_publishing");
    await tx.page.update({ where: { id: locked.id }, data: { status: to, statusChangedAt: new Date(), statusMessage: null } });
    await recordAuditEvent(
      ctx,
      { action: mode === "publish" ? "page.publish_requested" : "page.draft_sync_requested", entityType: "page", entityId: locked.id, metadata: { versionId, mode } },
      tx,
    );
  });

  try {
    return await enqueueWorkflow(
      { kind: "user", ctx },
      {
        type: "PAGE_PUBLISH",
        websiteId: preview.websiteId,
        pageId,
        input: { pageId, versionId, mode },
        idempotencyKey: `publish:${pageId}:${versionId}:${mode}`,
        reuseCompleted: false,
        event: (envelope) => pagePublishRequested.create({ ...envelope, pageId, pageVersionId: versionId, mode }),
      },
    );
  } catch (error) {
    // Don't leave the page locked in PUBLISHING if the job couldn't start.
    await markPagePublishFailed(ctx.organizationId, pageId, isAppError(error) ? error.message : "Publishing couldn't be started");
    throw error;
  }
}

// --- workflow steps ------------------------------------------------------------------

/** Everything the publish needs, minus secrets (safe to store as a step result). */
export async function loadPublishContext(organizationId: string, pageId: string, versionId: string) {
  const db = getDb();
  const page = await db.page.findFirst({
    where: { id: pageId, organizationId },
    include: { currentVersion: true, website: { select: { id: true, baseUrl: true } } },
  });
  if (!page) throw new NotFoundError("Page");
  if (page.status !== "PUBLISHING") throw new ConflictError("The page is no longer waiting to be published");
  if (page.currentVersionId !== versionId || !page.currentVersion) throw new ConflictError("The page changed after publishing was requested");
  assertPublishable({ ...page, status: "APPROVED" }); // status is PUBLISHING now; the rest of the policy still applies

  const credential = await db.integrationCredential.findFirst({
    where: { websiteId: page.websiteId, organizationId, provider: "WORDPRESS" },
    select: { config: true },
  });
  if (!credential) throw new ConflictError("This website isn't connected to WordPress");
  const config = credential.config as { postType: WordPressPostType; canPostStructuredData: boolean; seoMeta: { title?: string; description?: string; canonical?: string }; siteUrl: string };

  const version = page.currentVersion;
  const seo = await loadPageSeoContext(organizationId, versionId);
  const doc = seo.document;
  const postType = (page.externalPostType as WordPressPostType | null) ?? config.postType;

  const meta: Record<string, string> = {};
  if (config.seoMeta?.title) meta[config.seoMeta.title] = doc.seoTitle;
  if (config.seoMeta?.description) meta[config.seoMeta.description] = doc.metaDescription;
  // Empty clears an earlier override, so the SEO plugin falls back to the page's own URL.
  if (config.seoMeta?.canonical) meta[config.seoMeta.canonical] = page.canonicalUrl ?? "";
  else if (page.canonicalUrl) throw new ConflictError(CANONICAL_UNSUPPORTED);

  const post: Omit<PostInput, "status"> = {
    title: doc.h1,
    slug: doc.slug,
    content: documentToWordPressHtml(doc, {
      pageId: page.id,
      // Only send JSON-LD if WordPress will keep it; otherwise it would show as text.
      // Built from the current content, so the markup always matches the page.
      structuredData: config.canPostStructuredData ? pageStructuredData(seo).map((s) => s.jsonLd) : [],
    }),
    ...(postType === "posts" ? { excerpt: doc.metaDescription } : {}),
    ...(Object.keys(meta).length ? { meta } : {}),
  };

  return {
    pageId: page.id,
    websiteId: page.websiteId,
    versionId,
    versionNumber: version.versionNumber,
    existingPostId: page.externalId ? Number(page.externalId) : null,
    wasLive: page.externalStatus === "publish",
    postType,
    siteUrl: config.siteUrl,
    post,
  };
}

type PublishContext = Awaited<ReturnType<typeof loadPublishContext>>;

/** One publish record per workflow run (unique), so retries reuse it. */
export async function ensurePublishRecord(organizationId: string, workflowRunId: string, context: PublishContext, mode: PublishMode, userId: string | null) {
  const action: PublishAction = mode === "draft" ? "SYNC_DRAFT" : context.existingPostId ? "UPDATE" : "PUBLISH";
  const record = await getDb().publishRecord.upsert({
    where: { workflowRunId },
    create: {
      organizationId,
      websiteId: context.websiteId,
      pageId: context.pageId,
      pageVersionId: context.versionId,
      workflowRunId,
      publishedById: userId,
      action,
      status: "PENDING",
    },
    update: {},
  });
  return { id: record.id, action: record.action };
}

/**
 * Creates or updates the WordPress post. Decrypts credentials inside; the
 * return value holds no secrets.
 */
export async function upsertWordPressPost(organizationId: string, context: PublishContext, mode: PublishMode) {
  const { client, credentialId } = await getWordPressClient(organizationId, context.websiteId);
  const input: PostInput = { ...context.post, status: mode === "publish" ? "publish" : "draft" };

  try {
    let post: WordPressPost | null = null;

    // 1. The post we already created for this page.
    if (context.existingPostId) {
      const current = await client.get(context.postType, context.existingPostId).catch((error) => {
        if (isWordPressError(error) && error.kind === "not_found") return null; // deleted in WordPress: recreate below
        throw error;
      });
      if (current) {
        assertNotUnpublishing(current, mode);
        post = await client.update(context.postType, current.id, input);
      }
    }

    // 2. A post an earlier attempt created, whose response was lost.
    if (!post) {
      const matches = await client.findBySlug(context.postType, input.slug);
      const ours = matches.find((p) => hasPostMarker(p.content?.raw, context.pageId));
      const foreign = matches.find((p) => !hasPostMarker(p.content?.raw, context.pageId) && p.status !== "trash");
      if (ours) {
        assertNotUnpublishing(ours, mode);
        post = await client.update(context.postType, ours.id, input);
      } else if (foreign) {
        throw new WordPressError(
          "conflict",
          `WordPress already has a ${context.postType === "pages" ? "page" : "post"} at /${input.slug} that wasn't created by Rankwell. Change this page's slug, or remove the other one in WordPress.`,
        );
      }
    }

    // 3. Create it.
    if (!post) post = await client.create(context.postType, input);

    // Save the post ID straight away, so a retry updates this post.
    await getDb().page.updateMany({
      where: { id: context.pageId, organizationId },
      data: { externalId: String(post.id), externalPostType: context.postType },
    });
    await touchCredential(credentialId);
    return { postId: post.id, link: post.link, status: post.status, slug: post.slug };
  } catch (error) {
    if (isWordPressError(error) && (error.kind === "authentication" || error.kind === "forbidden")) {
      await markCredentialProblem(credentialId, error.message);
    }
    throw error;
  }
}

function assertNotUnpublishing(post: WordPressPost, mode: PublishMode) {
  if (mode === "draft" && post.status === "publish") {
    throw new WordPressError("conflict", "This page is live on WordPress. Sending it as a draft would take it offline; publish the update instead.");
  }
}

/** Records success: post ID, URL, status; the page becomes PUBLISHED (or back to APPROVED for drafts). */
export async function completePublish(
  organizationId: string,
  input: { workflowRunId: string; recordId: string; context: PublishContext; mode: PublishMode; result: { postId: number; link: string; status: string } },
) {
  const { context, mode, result } = input;
  const live = mode === "publish" && result.status === "publish";
  await getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, organizationId, context.pageId);
    const to = assertTransition(page.status, live ? "finish_publishing" : "finish_draft_sync");
    const now = new Date();
    await tx.page.update({
      where: { id: page.id },
      data: {
        status: to,
        statusChangedAt: now,
        statusMessage: null,
        externalId: String(result.postId),
        externalPostType: context.postType,
        externalStatus: result.status,
        lastSyncedVersionId: context.versionId,
        lastSyncedAt: now,
        ...(live ? { publishedUrl: result.link, publishedAt: now, publishedVersionId: context.versionId } : {}),
      },
    });
    await tx.publishRecord.update({
      where: { id: input.recordId },
      data: {
        status: "SUCCEEDED",
        externalId: String(result.postId),
        externalUrl: result.link,
        completedAt: now,
        response: { postId: result.postId, status: result.status, link: result.link },
        errorMessage: null,
      },
    });
    if (live) {
      // The opportunity's page is live: it's done.
      await tx.seoOpportunity.updateMany({ where: { pageId: page.id, organizationId, status: "IN_PROGRESS" }, data: { status: "COMPLETED", resolvedAt: now } });
      const website = await tx.website.findUnique({ where: { id: context.websiteId }, select: { clientWorkspaceId: true } });
      await recordPagePublished(
        { organizationId, clientWorkspaceId: website?.clientWorkspaceId, workflowRunId: input.workflowRunId, pageId: page.id, pageVersionId: context.versionId },
        tx,
      );
    }
    await recordSystemAuditEvent(
      organizationId,
      {
        action: live ? "page.published" : "page.draft_synced",
        entityType: "page",
        entityId: page.id,
        metadata: { versionId: context.versionId, postId: result.postId, url: result.link, workflowRunId: input.workflowRunId },
      },
      tx,
    );
  });
}

/** After a final failure: record it on the publish record and the page. */
export async function failPublish(organizationId: string, workflowRunId: string, pageId: string, message: string) {
  try {
    await getDb().publishRecord.updateMany({
      where: { workflowRunId, organizationId, status: "PENDING" },
      data: { status: "FAILED", errorMessage: message.slice(0, 1000), completedAt: new Date() },
    });
    await markPagePublishFailed(organizationId, pageId, message);
  } catch (error) {
    logger.error("Couldn't record publish failure", { workflowRunId, error: serializeError(error) });
    throw error;
  }
}

// --- status for the UI ------------------------------------------------------------------

export async function getPublishingStatus(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const db = getDb();
  const page = await db.page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    select: { id: true, websiteId: true, externalId: true, externalStatus: true, externalPostType: true, publishedUrl: true, publishedAt: true, lastSyncedAt: true, lastSyncedVersionId: true },
  });
  if (!page) throw new NotFoundError("Page");

  const [records, latestRun, credential] = await Promise.all([
    db.publishRecord.findMany({
      where: { pageId: page.id, organizationId: ctx.organizationId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        action: true,
        status: true,
        externalUrl: true,
        errorMessage: true,
        createdAt: true,
        completedAt: true,
        pageVersion: { select: { versionNumber: true } },
        publishedBy: { select: { name: true, email: true } },
      },
    }),
    db.workflowRun.findFirst({
      where: { organizationId: ctx.organizationId, pageId: page.id, type: "PAGE_PUBLISH" },
      orderBy: { createdAt: "desc" },
      select: { id: true, type: true, status: true, progress: true, currentStep: true, attempt: true, errorMessage: true, createdAt: true, startedAt: true, finishedAt: true, website: { select: { id: true, name: true } } },
    }),
    db.integrationCredential.findFirst({
      where: { websiteId: page.websiteId, organizationId: ctx.organizationId, provider: "WORDPRESS" },
      select: { status: true, config: true },
    }),
  ]);

  const siteUrl = (credential?.config as { siteUrl?: string } | null)?.siteUrl;
  return {
    page,
    connection: credential ? { status: credential.status, siteUrl: siteUrl ?? null } : null,
    editUrl: siteUrl && page.externalId ? `${siteUrl.replace(/\/+$/, "")}/wp-admin/post.php?post=${page.externalId}&action=edit` : null,
    records,
    latestRun: latestRun ? toWorkflowRunDto(latestRun) : null,
  };
}
