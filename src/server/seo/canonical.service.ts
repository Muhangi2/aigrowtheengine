import "server-only";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { isPageBusy } from "@/lib/pages/lifecycle";
import { containment, shingles } from "@/lib/quality/similarity";
import { documentText } from "@/lib/quality/text";
import { pageUrlFor, resolveCanonical, sameUrl, validateCanonicalOverride } from "@/lib/seo/canonical";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { lockPage } from "@/server/pages/page-lifecycle.service";
import { versionToDocument } from "@/server/pages/version-document";
import { evaluateVersionQualitySafely } from "@/server/quality/quality.service";
import type { WordPressConfig } from "@/server/wordpress/connection.service";

/**
 * Canonical URLs per page. A page is its own canonical unless someone points
 * it at another URL on the site, usually the original of a near-duplicate.
 * The override is sent to WordPress through the SEO plugin's canonical field
 * on the next publish.
 */

/** Overlap (share of this page's 5-word runs found in the other) worth showing as a possible duplicate. */
export const DUPLICATE_THRESHOLD = 0.45;
const MAX_DUPLICATES = 5;

export type DuplicateCandidate = {
  pageId: string;
  title: string;
  url: string;
  live: boolean;
  overlap: number;
  /** The other page already points its canonical somewhere else. */
  canonicalElsewhere: boolean;
  /** This page's canonical already points at it. */
  isCanonicalTarget: boolean;
};

export async function getCanonicalOverview(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const db = getDb();
  const page = await db.page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    select: {
      id: true,
      status: true,
      publishedUrl: true,
      canonicalUrl: true,
      externalStatus: true,
      lastSyncedAt: true,
      website: { select: { id: true, baseUrl: true, domain: true } },
      currentVersion: true,
    },
  });
  if (!page) throw new NotFoundError("Page");
  const site = page.website;
  const selfUrl = pageUrlFor({ publishedUrl: page.publishedUrl, slug: page.currentVersion?.slug ?? null }, site);
  const canonical = resolveCanonical(selfUrl, page.canonicalUrl);

  const [others, wordpress] = await Promise.all([
    db.page.findMany({
      where: { organizationId: ctx.organizationId, websiteId: site.id, id: { not: page.id }, currentVersionId: { not: null } },
      select: { id: true, title: true, status: true, publishedUrl: true, canonicalUrl: true, currentVersion: true },
      take: 300,
    }),
    db.integrationCredential.findFirst({
      where: { websiteId: site.id, organizationId: ctx.organizationId, provider: "WORDPRESS" },
      select: { config: true },
    }),
  ]);

  const duplicates: DuplicateCandidate[] = [];
  if (page.currentVersion) {
    const mine = shingles(documentText(versionToDocument(page.currentVersion)));
    for (const other of others) {
      if (!other.currentVersion) continue;
      const overlap = containment(mine, shingles(documentText(versionToDocument(other.currentVersion))));
      if (overlap < DUPLICATE_THRESHOLD) continue;
      const url = pageUrlFor({ publishedUrl: other.publishedUrl, slug: other.currentVersion.slug }, site);
      duplicates.push({
        pageId: other.id,
        title: other.title,
        url,
        live: other.status === "PUBLISHED",
        overlap,
        canonicalElsewhere: Boolean(other.canonicalUrl && !sameUrl(other.canonicalUrl, url)),
        isCanonicalTarget: !canonical.isSelf && sameUrl(canonical.url, url),
      });
    }
    duplicates.sort((a, b) => b.overlap - a.overlap);
  }

  const seoMeta = (wordpress?.config as Partial<WordPressConfig> | null)?.seoMeta;
  return {
    pageId: page.id,
    selfUrl,
    canonicalUrl: canonical.url,
    isSelf: canonical.isSelf,
    busy: isPageBusy(page.status),
    /** null: no WordPress connection. false: connected, but no canonical field to write. */
    wordpressCanonicalField: wordpress ? Boolean(seoMeta?.canonical) : null,
    /** The live page may still have the previous canonical until it's published again. */
    needsRepublish: page.externalStatus === "publish",
    duplicates: duplicates.slice(0, MAX_DUPLICATES),
  };
}

const setCanonicalSchema = z.object({ canonicalUrl: z.string().max(2100).nullable() });

/** Sets (or clears, with null) the page's canonical override. */
export async function setPageCanonical(ctx: AuthContext, pageId: string, input: unknown) {
  authorize(ctx, "content:edit");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const { canonicalUrl } = setCanonicalSchema.parse(input);
  const db = getDb();

  const result = await db.$transaction(async (tx) => {
    const locked = await lockPage(tx, ctx.organizationId, pageId);
    const page = await tx.page.findUniqueOrThrow({
      where: { id: locked.id },
      select: {
        id: true,
        websiteId: true,
        status: true,
        publishedUrl: true,
        canonicalUrl: true,
        currentVersionId: true,
        currentVersion: { select: { slug: true } },
        website: { select: { baseUrl: true, domain: true } },
      },
    });
    if (isPageBusy(page.status)) throw new ConflictError("The page is being generated or published. Try again when it finishes.");

    const selfUrl = pageUrlFor({ publishedUrl: page.publishedUrl, slug: page.currentVersion?.slug ?? null }, page.website);
    const checked = validateCanonicalOverride(canonicalUrl, page.website, selfUrl);
    if (!checked.ok) throw new ValidationError(checked.error);

    if (checked.url) {
      // Refuse loops and chains through another page of ours.
      const others = await tx.page.findMany({
        where: { organizationId: ctx.organizationId, websiteId: page.websiteId, id: { not: page.id }, canonicalUrl: { not: null } },
        select: { title: true, publishedUrl: true, canonicalUrl: true, currentVersion: { select: { slug: true } } },
      });
      for (const other of others) {
        const otherUrl = pageUrlFor({ publishedUrl: other.publishedUrl, slug: other.currentVersion?.slug ?? null }, page.website);
        if (!sameUrl(otherUrl, checked.url) || !other.canonicalUrl || sameUrl(other.canonicalUrl, otherUrl)) continue;
        if (sameUrl(other.canonicalUrl, selfUrl)) {
          throw new ConflictError(`"${other.title}" already points its canonical at this page. Clear that one first, or keep this page as the original.`);
        }
        throw new ConflictError(`"${other.title}" points its canonical at ${other.canonicalUrl}. Point this page there directly.`);
      }
    }

    const previous = page.canonicalUrl;
    if ((previous ?? null) === checked.url) return { changed: false, canonicalUrl: checked.url, versionId: page.currentVersionId };
    await tx.page.update({ where: { id: page.id }, data: { canonicalUrl: checked.url } });
    await recordAuditEvent(
      ctx,
      { action: "page.canonical_changed", entityType: "page", entityId: page.id, metadata: { from: previous, to: checked.url } },
      tx,
    );
    return { changed: true, canonicalUrl: checked.url, versionId: page.currentVersionId };
  });

  // Duplicate and canonical checks depend on this; refresh the current version's report.
  if (result.changed && result.versionId) await evaluateVersionQualitySafely(ctx.organizationId, result.versionId);
  return { canonicalUrl: result.canonicalUrl, changed: result.changed };
}
