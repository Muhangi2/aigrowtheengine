import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  buildFaqJsonLd,
  documentToMarkdown,
  documentWordCount,
  documentsEqual,
  findPlaceholders,
  type PageDocument,
} from "@/lib/pages/document";
import { PAGE_STATUS_LABELS, isPageEditable } from "@/lib/pages/lifecycle";
import { savePageSchema } from "@/lib/validation/page";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { readStoredGeneration, type StoredGeneration } from "@/server/content/stored-version";
import { assertTransition, lockPage } from "./page-lifecycle.service";
import { versionToDocument } from "./version-document";
import { evaluateVersionQualitySafely } from "@/server/quality/quality.service";

/**
 * Editing never changes an existing version: each save adds a new version
 * (history is preserved) and makes it current. A save is based on the
 * version the editor opened; if someone saved a newer one meanwhile, the
 * save is refused instead of silently overwriting their work.
 */

type VersionRow = Prisma.PageVersionGetPayload<object>;

export { versionToDocument };

/** The page and its current version, ready for the editor. */
export async function getPageForEditing(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const page = await getDb().page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    include: {
      website: { select: { id: true, name: true, domain: true, baseUrl: true } },
      currentVersion: true,
    },
  });
  if (!page) throw new NotFoundError("Page");
  return {
    page,
    version: page.currentVersion,
    document: page.currentVersion ? versionToDocument(page.currentVersion) : null,
  };
}

export async function savePageVersion(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:edit");
  const { baseVersionId, document, changeSummary } = savePageSchema.parse(input);
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");

  const saved = await getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, ctx.organizationId, pageId);
    assertEditable(page.status);
    if (page.current_version_id !== baseVersionId) {
      throw new ConflictError("Someone saved a newer version while you were editing. Reload to see it, then reapply your changes.");
    }

    const base = await tx.pageVersion.findUniqueOrThrow({ where: { id: baseVersionId } });
    if (documentsEqual(versionToDocument(base), document)) throw new ValidationError("There are no changes to save");

    const version = await createVersion(tx, ctx, page.id, base, document, changeSummary ?? "Edited");
    const to = assertTransition(page.status, "edit");
    await tx.page.update({
      where: { id: page.id },
      data: { currentVersionId: version.id, status: to, statusChangedAt: to !== page.status ? new Date() : undefined, statusMessage: null },
    });
    await recordAuditEvent(
      ctx,
      {
        action: "page.edited",
        entityType: "page",
        entityId: page.id,
        metadata: { versionId: version.id, versionNumber: version.versionNumber, baseVersionNumber: base.versionNumber, from: page.status, to },
      },
      tx,
    );
    return version;
  });
  // Every version gets a quality report. A failure to run the checks must not undo the save.
  await evaluateVersionQualitySafely(ctx.organizationId, saved.id);
  return saved;
}

/** Restores an older version by copying it into a new version. History is kept. */
export async function restorePageVersion(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:edit");
  const { versionNumber, baseVersionId } = z
    .object({ versionNumber: z.number().int().min(1), baseVersionId: z.uuid() })
    .parse(input);
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");

  const restored = await getDb().$transaction(async (tx) => {
    const page = await lockPage(tx, ctx.organizationId, pageId);
    assertEditable(page.status);
    if (page.current_version_id !== baseVersionId) {
      throw new ConflictError("This page has a newer version. Reload before restoring.");
    }
    const source = await tx.pageVersion.findFirst({ where: { pageId: page.id, versionNumber } });
    if (!source) throw new NotFoundError("Page version");
    if (source.id === page.current_version_id) throw new ValidationError("That's already the current version");

    const version = await createVersion(tx, ctx, page.id, source, versionToDocument(source), `Restored version ${versionNumber}`);
    const to = assertTransition(page.status, "edit");
    await tx.page.update({
      where: { id: page.id },
      data: { currentVersionId: version.id, status: to, statusChangedAt: to !== page.status ? new Date() : undefined },
    });
    await recordAuditEvent(
      ctx,
      { action: "page.version_restored", entityType: "page", entityId: page.id, metadata: { restoredVersionNumber: versionNumber, versionNumber: version.versionNumber } },
      tx,
    );
    return version;
  });
  await evaluateVersionQualitySafely(ctx.organizationId, restored.id);
  return restored;
}

function assertEditable(status: Parameters<typeof isPageEditable>[0]) {
  if (!isPageEditable(status)) {
    throw new ConflictError(`The page can't be edited while it's ${PAGE_STATUS_LABELS[status].toLowerCase()}. Try again when it finishes.`);
  }
}

/** Writes a new version from a document, carrying forward provenance and non-edited data. */
async function createVersion(
  tx: Prisma.TransactionClient,
  ctx: AuthContext,
  pageId: string,
  base: VersionRow,
  document: PageDocument,
  changeSummary: string,
) {
  const latest = await tx.pageVersion.aggregate({ where: { pageId }, _max: { versionNumber: true } });
  const stored = readStoredGeneration(base.outline);
  const wordCount = documentWordCount(document);
  const placeholders = findPlaceholders(document);

  // FAQ structured data is rebuilt from the FAQs so it always matches the page.
  const faqJsonLd = buildFaqJsonLd(document.faqs);
  const structuredData = [
    ...(stored?.structuredData ?? []).filter((s) => s.type !== "FAQPage"),
    ...(faqJsonLd ? [{ type: "FAQPage", jsonLd: faqJsonLd }] : []),
  ];

  const outline: StoredGeneration = {
    kind: "page-document",
    sections: document.sections,
    faqs: document.faqs,
    internalLinks: stored?.internalLinks ?? [],
    structuredData,
    sources: stored?.sources ?? [],
    missingInformation: placeholders.length ? (stored?.missingInformation ?? []) : [],
    validation: {
      errors: [],
      warnings: [
        ...(placeholders.length ? [{ code: "placeholders", message: `${placeholders.length} placeholder(s) need real information before publishing.` }] : []),
        ...(document.seoTitle.length > 65 ? [{ code: "title_long", message: `SEO title is ${document.seoTitle.length} characters (aim for 50–60).` }] : []),
        ...(document.metaDescription.length > 170 ? [{ code: "meta_long", message: `Meta description is ${document.metaDescription.length} characters (aim for 140–160).` }] : []),
      ],
      wordCount,
      removed: { internalLinks: 0, sources: 0, structuredData: 0 },
    },
    generation: stored?.generation ?? null,
    edit: { baseVersionNumber: base.versionNumber, editedById: ctx.userId },
  };

  return tx.pageVersion.create({
    data: {
      organizationId: ctx.organizationId,
      pageId,
      versionNumber: (latest._max.versionNumber ?? 0) + 1,
      title: document.seoTitle,
      content: documentToMarkdown(document),
      contentFormat: "MARKDOWN",
      metaTitle: document.seoTitle,
      metaDescription: document.metaDescription,
      slug: document.slug,
      h1: document.h1,
      outline: JSON.parse(JSON.stringify(outline)),
      wordCount,
      source: "HUMAN_EDITED",
      createdById: ctx.userId,
      changeSummary,
    },
  });
}
