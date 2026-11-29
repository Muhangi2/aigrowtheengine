import "server-only";
import { z } from "zod";
import type { PageStatus } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";

const STATUSES = ["DRAFT", "GENERATING", "REVIEW_REQUIRED", "APPROVED", "PUBLISHING", "PUBLISHED", "FAILED"] as const;

const filtersSchema = z.object({
  status: z.enum(STATUSES).optional().catch(undefined),
  websiteId: z.uuid().optional().catch(undefined),
});

/** Pages in the organisation, most recently changed first, with counts per status. */
export async function listPages(ctx: AuthContext, rawFilters: unknown = {}) {
  authorize(ctx, "content:view");
  const filters = filtersSchema.parse(rawFilters);
  const db = getDb();
  const [pages, counts] = await Promise.all([
    db.page.findMany({
      where: {
        organizationId: ctx.organizationId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.websiteId ? { websiteId: filters.websiteId } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: {
        id: true,
        title: true,
        status: true,
        statusChangedAt: true,
        updatedAt: true,
        website: { select: { id: true, name: true } },
        currentVersion: { select: { versionNumber: true, wordCount: true, source: true, qualityStatus: true } },
        approvedVersion: { select: { versionNumber: true } },
      },
    }),
    db.page.groupBy({ by: ["status"], where: { organizationId: ctx.organizationId }, _count: true }),
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count])) as Partial<Record<PageStatus, number>>;
  return { pages, counts: byStatus };
}

/** A page with its version history and one selected version (current by default). */
export async function getPageWithVersion(ctx: AuthContext, pageId: string, versionNumber?: number) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const db = getDb();

  const page = await db.page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    include: {
      website: { select: { id: true, name: true, domain: true, baseUrl: true } },
      opportunities: { select: { id: true, title: true }, take: 1 },
      approvedBy: { select: { name: true, email: true } },
      versions: {
        orderBy: { versionNumber: "desc" },
        select: {
          id: true,
          versionNumber: true,
          source: true,
          createdAt: true,
          wordCount: true,
          changeSummary: true,
          createdBy: { select: { name: true, email: true } },
        },
      },
    },
  });
  if (!page) throw new NotFoundError("Page");

  const current = page.versions.find((v) => v.id === page.currentVersionId) ?? page.versions[0];
  const selectedNumber = versionNumber ?? current?.versionNumber;
  const version =
    selectedNumber === undefined
      ? null
      : await db.pageVersion.findFirst({ where: { pageId: page.id, organizationId: ctx.organizationId, versionNumber: selectedNumber } });
  if (versionNumber !== undefined && !version) throw new NotFoundError("Page version");

  return { page, version, isCurrent: version?.id === page.currentVersionId };
}
