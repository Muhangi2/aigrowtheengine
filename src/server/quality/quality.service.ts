import "server-only";
import { z } from "zod";
import type { QualityStatus } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { logger, serializeError } from "@/lib/logger";
import { getPageTemplate } from "@/lib/page-templates";
import { runQualityChecks, type QualityInput, type QualityReport, type ReviewStatus } from "@/lib/quality";
import { documentText } from "@/lib/quality/text";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { pageUrlFor } from "@/lib/seo/canonical";
import { pageSelfUrl, pageStructuredData, seoVersionInclude, toSeoContext } from "@/server/seo/page-seo-context";
import { versionToDocument } from "@/server/pages/version-document";

/**
 * Runs the deterministic quality checks for a page version and stores the
 * report on it. Called after generation, after every save, and again
 * (fresh) before submission and approval, because other pages on the site
 * can change in the meantime (duplicates, URL clashes).
 */

const STATUS_MAP: Record<ReviewStatus, QualityStatus> = {
  ready_for_review: "READY_FOR_REVIEW",
  needs_attention: "NEEDS_ATTENTION",
  blocked: "BLOCKED",
};

/** Gathers everything the checks need. Scoped to the organisation. */
export async function buildQualityInput(organizationId: string, versionId: string): Promise<QualityInput> {
  const db = getDb();
  const version = await db.pageVersion.findFirst({ where: { id: versionId, organizationId }, include: seoVersionInclude });
  if (!version) throw new NotFoundError("Page version");
  const { page } = version;
  const website = page.website;
  const seo = toSeoContext(version);
  const stored = seo.stored;
  const templateKey = seo.page.templateKey;

  const [otherPages, published, planned] = await Promise.all([
    db.page.findMany({
      where: { organizationId, websiteId: website.id, id: { not: page.id }, currentVersionId: { not: null } },
      select: { id: true, title: true, publishedUrl: true, canonicalUrl: true, currentVersion: true },
      take: 300,
    }),
    db.page.findMany({
      where: { organizationId, websiteId: website.id, status: "PUBLISHED", publishedUrl: { not: null } },
      select: { title: true, publishedUrl: true },
    }),
    db.seoOpportunity.findMany({
      where: { organizationId, websiteId: website.id, status: { in: ["ACCEPTED", "IN_PROGRESS", "COMPLETED"] }, NOT: { pageId: page.id } },
      select: { title: true, templateKey: true, templateInputs: true },
      take: 200,
    }),
  ]);

  const plannedUrls = planned.flatMap((o) => {
    const t = getPageTemplate(o.templateKey);
    const parsed = t?.inputSchema.safeParse(o.templateInputs);
    return t && parsed?.success ? [{ url: `${website.baseUrl}/${t.slug(parsed.data)}`, title: o.title }] : [];
  });

  return {
    document: seo.document,
    website: {
      name: website.name,
      baseUrl: website.baseUrl,
      domain: website.domain,
      businessDescription: website.businessDescription,
      approvedFacts: website.approvedFacts,
    },
    page: {
      templateKey,
      templateInputs: seo.page.templateInputs,
      primaryKeyword: seo.page.primaryKeyword,
      url: pageSelfUrl(seo),
      canonicalUrl: seo.page.canonicalUrl,
      minWords: templateKey === "comparison" ? 1000 : templateKey === "use-case" ? 800 : 700,
    },
    internalLinks: stored?.internalLinks ?? [],
    // Built from the current content, so it's what publishing will send.
    structuredData: pageStructuredData(seo),
    sources: stored?.sources ?? [],
    knownUrls: [...published.map((p) => ({ url: p.publishedUrl!, title: p.title })), ...plannedUrls],
    otherPages: otherPages
      .filter((p) => p.currentVersion)
      .map((p) => {
        const doc = versionToDocument(p.currentVersion!);
        return {
          pageId: p.id,
          title: p.title,
          slug: p.currentVersion!.slug,
          seoTitle: p.currentVersion!.metaTitle,
          metaDescription: p.currentVersion!.metaDescription,
          text: documentText(doc),
          url: pageUrlFor({ publishedUrl: p.publishedUrl, slug: p.currentVersion!.slug }, website),
          canonicalUrl: p.canonicalUrl,
        };
      }),
  };
}

/** Runs the checks and saves the report on the version. */
export async function evaluateVersionQuality(organizationId: string, versionId: string): Promise<QualityReport> {
  const report = runQualityChecks(await buildQualityInput(organizationId, versionId));
  await getDb().pageVersion.updateMany({
    where: { id: versionId, organizationId },
    data: {
      qualityReport: JSON.parse(JSON.stringify(report)),
      qualityStatus: STATUS_MAP[report.status],
      qualityCheckedAt: new Date(report.generatedAt),
    },
  });
  return report;
}

/**
 * Like evaluateVersionQuality, but never throws: a failed check run is
 * logged and the version simply has no fresh report. For use right after a
 * save, where the save itself must not fail because of the checks.
 */
export async function evaluateVersionQualitySafely(organizationId: string, versionId: string) {
  try {
    return await evaluateVersionQuality(organizationId, versionId);
  } catch (error) {
    logger.error("Quality checks failed to run", { organizationId, versionId, error: serializeError(error) });
    return null;
  }
}

/** Re-runs the checks on a page's current version (e.g. after other pages changed). */
export async function rerunQualityChecks(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const page = await getDb().page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    select: { currentVersionId: true },
  });
  if (!page?.currentVersionId) throw new NotFoundError("Page");
  return evaluateVersionQuality(ctx.organizationId, page.currentVersionId);
}

export function readQualityReport(value: unknown): QualityReport | null {
  if (!value || typeof value !== "object" || !("status" in value) || !("checksVersion" in value)) return null;
  return value as QualityReport;
}
