import "server-only";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { applyLinks, maxInternalLinks, suggestLinks, type LinkablePage } from "@/lib/linking/engine";
import { documentWordCount } from "@/lib/pages/document";
import { isPageEditable } from "@/lib/pages/lifecycle";
import { documentText } from "@/lib/quality/text";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { readStoredGeneration } from "@/server/content/stored-version";
import { savePageVersion } from "@/server/pages/page-editor.service";
import { versionToDocument } from "@/server/pages/version-document";

/**
 * Internal links between pages of the same website.
 *
 *   refresh  recompute suggestions for a page (editors and up)
 *   review   see suggestions, applied links, broken links and inbound links
 *   apply    insert the chosen suggestions as a new page version
 *   reject   decline a suggestion; it won't be suggested again
 *
 * Links are stored by page ID, not URL, so a target's current live URL is
 * used when a link is inserted. Only live (published) targets can be
 * inserted, to avoid broken links.
 */

const linkSelect = {
  id: true,
  status: true,
  origin: true,
  anchorText: true,
  sectionIndex: true,
  context: true,
  score: true,
  reasons: true,
  reviewedAt: true,
  sourcePage: { select: { id: true, title: true, status: true } },
  targetPage: { select: { id: true, title: true, status: true, publishedUrl: true } },
} as const;

/** Loads the website's pages in the shape the engine needs. */
async function loadSitePages(organizationId: string, websiteId: string): Promise<(LinkablePage & { status: string })[]> {
  const pages = await getDb().page.findMany({
    where: { organizationId, websiteId, currentVersionId: { not: null } },
    include: {
      currentVersion: true,
      opportunities: {
        take: 1,
        select: { templateKey: true, templateInputs: true, keywords: { select: { isPrimary: true, keyword: { select: { term: true } } } } },
      },
    },
    take: 1000,
  });
  return pages.map((p) => {
    const doc = versionToDocument(p.currentVersion!);
    const opportunity = p.opportunities[0];
    const terms = opportunity?.keywords ?? [];
    return {
      id: p.id,
      websiteId: p.websiteId,
      status: p.status,
      title: p.title,
      h1: doc.h1,
      // Only live pages have a URL that won't break.
      url: p.publishedUrl && p.externalStatus === "publish" ? p.publishedUrl : null,
      slug: doc.slug || p.slug,
      primaryKeyword: terms.find((k) => k.isPrimary)?.keyword.term ?? null,
      keywords: terms.map((k) => k.keyword.term),
      templateKey: opportunity?.templateKey ?? p.templateKey,
      templateInputs: (opportunity?.templateInputs ?? null) as Record<string, unknown> | null,
      text: documentText(doc),
    };
  });
}

async function loadSourcePage(ctx: AuthContext, pageId: string) {
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const page = await getDb().page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    include: { currentVersion: true, website: { select: { id: true, baseUrl: true } } },
  });
  if (!page) throw new NotFoundError("Page");
  if (!page.currentVersion) throw new ConflictError("The page has no content yet");
  return page;
}

/** Recomputes suggestions for a page and records links already in its text. */
export async function refreshLinkSuggestions(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:edit");
  const page = await loadSourcePage(ctx, pageId);
  const db = getDb();
  const sitePages = await loadSitePages(ctx.organizationId, page.websiteId);
  const self = sitePages.find((p) => p.id === page.id)!;
  const document = versionToDocument(page.currentVersion!);
  const stored = readStoredGeneration(page.currentVersion!.outline);

  const rows = await db.internalLink.findMany({ where: { sourcePageId: page.id, organizationId: ctx.organizationId } });
  const rejected = rows.filter((r) => r.status === "REJECTED").map((r) => r.targetPageId);

  const plan = suggestLinks(
    { ...self, document, baseUrl: page.website.baseUrl, aiSuggestedUrls: stored?.internalLinks.map((l) => l.targetUrl) ?? [] },
    sitePages,
    { excludeTargetIds: rejected },
  );
  const liveTargets = new Set(sitePages.filter((p) => p.url).map((p) => p.id));
  const inText = new Map(plan.existing.filter((l) => l.targetPageId).map((l) => [l.targetPageId!, l]));

  await db.$transaction(async (tx) => {
    // Links already in the content: record them; flag ones whose target isn't live.
    for (const [targetPageId, link] of inText) {
      const status = liveTargets.has(targetPageId) ? "APPLIED" : "BROKEN";
      await tx.internalLink.upsert({
        where: { sourcePageId_targetPageId: { sourcePageId: page.id, targetPageId } },
        create: {
          organizationId: ctx.organizationId,
          websiteId: page.websiteId,
          sourcePageId: page.id,
          targetPageId,
          status,
          origin: "content",
          anchorText: link.anchorText,
          sectionIndex: link.sectionIndex >= 0 ? link.sectionIndex : null,
          sourceVersionId: page.currentVersionId,
        },
        update: { status, anchorText: link.anchorText, sourceVersionId: page.currentVersionId },
      });
    }
    // Links recorded as applied that are no longer in the text were removed by an edit.
    await tx.internalLink.deleteMany({
      where: { sourcePageId: page.id, status: { in: ["APPLIED", "BROKEN"] }, targetPageId: { notIn: [...inText.keys()] } },
    });

    // Suggestions: replace the previous set, keeping people's decisions.
    const keep = new Set(plan.suggestions.map((s) => s.targetPageId));
    await tx.internalLink.deleteMany({ where: { sourcePageId: page.id, status: "SUGGESTED", targetPageId: { notIn: [...keep] } } });
    for (const s of plan.suggestions) {
      if (inText.has(s.targetPageId)) continue;
      const data = {
        status: "SUGGESTED" as const,
        origin: "engine",
        anchorText: s.anchorText,
        sectionIndex: s.sectionIndex,
        context: s.context,
        score: s.score,
        reasons: s.reasons,
        sourceVersionId: page.currentVersionId,
      };
      await tx.internalLink.upsert({
        where: { sourcePageId_targetPageId: { sourcePageId: page.id, targetPageId: s.targetPageId } },
        create: { organizationId: ctx.organizationId, websiteId: page.websiteId, sourcePageId: page.id, targetPageId: s.targetPageId, ...data },
        update: data,
      });
    }
  });

  return getPageLinks(ctx, page.id);
}

/** Everything the review UI needs for a page. */
export async function getPageLinks(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:view");
  const page = await loadSourcePage(ctx, pageId);
  const db = getDb();
  const [outbound, inbound] = await Promise.all([
    db.internalLink.findMany({ where: { sourcePageId: page.id, organizationId: ctx.organizationId }, orderBy: [{ score: "desc" }], select: linkSelect }),
    db.internalLink.findMany({
      where: { targetPageId: page.id, organizationId: ctx.organizationId, status: { in: ["APPLIED", "SUGGESTED"] } },
      orderBy: { score: "desc" },
      select: linkSelect,
    }),
  ]);
  const document = versionToDocument(page.currentVersion!);
  const applied = outbound.filter((l) => l.status === "APPLIED").length;
  return {
    pageStatus: page.status,
    currentVersionId: page.currentVersionId!,
    limit: { max: maxInternalLinks(documentWordCount(document)), used: applied },
    suggestions: outbound
      .filter((l) => l.status === "SUGGESTED")
      .map((l) => ({ ...l, linkable: Boolean(l.targetPage.publishedUrl && l.targetPage.status !== "GENERATING") && l.sectionIndex !== null })),
    applied: outbound.filter((l) => l.status === "APPLIED"),
    broken: outbound.filter((l) => l.status === "BROKEN"),
    rejected: outbound.filter((l) => l.status === "REJECTED"),
    inbound,
  };
}

const applySchema = z.object({
  baseVersionId: z.uuid(),
  linkIds: z.array(z.uuid()).min(1, "Choose at least one link").max(20),
});

/**
 * Inserts the chosen suggestions into the page as a new version (which, like
 * any edit, needs approval again). Only live targets are inserted.
 */
export async function applyLinkSuggestions(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:edit");
  const { baseVersionId, linkIds } = applySchema.parse(input);
  const page = await loadSourcePage(ctx, pageId);
  if (!isPageEditable(page.status)) throw new ConflictError("The page can't be edited right now. Try again when the current job finishes.");
  if (page.currentVersionId !== baseVersionId) throw new ConflictError("The page has a newer version. Refresh the suggestions and try again.");

  const db = getDb();
  const links = await db.internalLink.findMany({
    where: { id: { in: linkIds }, sourcePageId: page.id, organizationId: ctx.organizationId },
    include: { targetPage: { select: { publishedUrl: true, externalStatus: true, title: true } } },
  });
  if (links.length !== linkIds.length) throw new NotFoundError("Link suggestion");
  const notSuggested = links.filter((l) => l.status !== "SUGGESTED");
  if (notSuggested.length) throw new ConflictError("Some of these links have already been applied or rejected. Refresh and try again.");
  const notLive = links.filter((l) => !l.targetPage.publishedUrl || l.targetPage.externalStatus !== "publish");
  if (notLive.length) {
    throw new ConflictError(`${notLive.map((l) => `"${l.targetPage.title}"`).join(", ")} isn't published yet, so the link would be broken.`);
  }

  const document = versionToDocument(page.currentVersion!);
  const { document: updated, applied, skipped } = applyLinks(
    document,
    links.map((l) => ({ id: l.id, sectionIndex: l.sectionIndex, anchorText: l.anchorText, url: l.targetPage.publishedUrl! })),
  );
  if (applied.length === 0) throw new ValidationError("None of the anchors could be found in the current text. Refresh the suggestions.");

  const version = await savePageVersion(ctx, page.id, {
    baseVersionId,
    document: updated,
    changeSummary: `Added ${applied.length} internal link${applied.length === 1 ? "" : "s"}`,
  });
  await db.$transaction(async (tx) => {
    await tx.internalLink.updateMany({
      where: { id: { in: applied } },
      data: { status: "APPLIED", appliedVersionId: version.id, reviewedById: ctx.userId, reviewedAt: new Date() },
    });
    await recordAuditEvent(
      ctx,
      { action: "page.internal_links_added", entityType: "page", entityId: page.id, metadata: { versionId: version.id, linkIds: applied, skipped } },
      tx,
    );
  });
  return { versionNumber: version.versionNumber, applied: applied.length, skipped: skipped.length };
}

/** Declines suggestions; they won't be suggested again for this page. */
export async function rejectLinkSuggestion(ctx: AuthContext, linkId: string) {
  authorize(ctx, "content:edit");
  if (!z.uuid().safeParse(linkId).success) throw new NotFoundError("Link suggestion");
  const { count } = await getDb().internalLink.updateMany({
    where: { id: linkId, organizationId: ctx.organizationId, status: "SUGGESTED" },
    data: { status: "REJECTED", reviewedById: ctx.userId, reviewedAt: new Date() },
  });
  if (count === 0) throw new NotFoundError("Link suggestion");
}

/** Undoes a rejection so the link can be suggested again on the next refresh. */
export async function restoreLinkSuggestion(ctx: AuthContext, linkId: string) {
  authorize(ctx, "content:edit");
  if (!z.uuid().safeParse(linkId).success) throw new NotFoundError("Link suggestion");
  const { count } = await getDb().internalLink.deleteMany({ where: { id: linkId, organizationId: ctx.organizationId, status: "REJECTED" } });
  if (count === 0) throw new NotFoundError("Link suggestion");
}
