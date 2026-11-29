import "server-only";
import type { PageType } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { getPageTemplate, type TemplateInputs } from "@/lib/page-templates";
import { slugify } from "@/lib/slug";
import { buildContentBrief, type ContentBrief } from "./brief";

/**
 * Loads everything page generation needs. Runs inside workflows (no user
 * session), so every query is scoped by the organisation from the workflow
 * envelope.
 */

export const GENERATABLE_STATUSES = ["ACCEPTED", "IN_PROGRESS"] as const;

export async function loadGenerationContext(organizationId: string, opportunityId: string) {
  const db = getDb();
  const opportunity = await db.seoOpportunity.findFirst({
    where: { id: opportunityId, organizationId },
    include: {
      website: true,
      keywords: { include: { keyword: { select: { id: true, term: true, searchVolume: true } } } },
    },
  });
  if (!opportunity) throw new NotFoundError("Opportunity");
  if (!(GENERATABLE_STATUSES as readonly string[]).includes(opportunity.status)) {
    throw new ConflictError("Only accepted or in-progress opportunities can be generated");
  }

  const template = getPageTemplate(opportunity.templateKey);
  if (!template) throw new ConflictError(`Unknown page template "${opportunity.templateKey}"`);

  const website = opportunity.website;
  const [publishedPages, plannedOpportunities] = await Promise.all([
    db.page.findMany({
      where: { websiteId: website.id, organizationId, status: "PUBLISHED", publishedUrl: { not: null } },
      select: { title: true, publishedUrl: true },
      orderBy: { publishedAt: "desc" },
      take: 20,
    }),
    db.seoOpportunity.findMany({
      where: { websiteId: website.id, organizationId, id: { not: opportunity.id }, status: { in: ["ACCEPTED", "IN_PROGRESS", "COMPLETED"] } },
      select: { title: true, templateKey: true, templateInputs: true },
      orderBy: [{ priority: "asc" }, { score: "desc" }],
      take: 20,
    }),
  ]);

  const planned = plannedOpportunities.flatMap((o) => {
    const t = getPageTemplate(o.templateKey);
    const parsed = t?.inputSchema.safeParse(o.templateInputs);
    if (!t || !parsed?.success) return [];
    return [{ title: o.title, url: `${website.baseUrl}/${t.slug(parsed.data)}`, status: "planned" as const }];
  });

  const brief: ContentBrief = buildContentBrief({
    website,
    opportunity: {
      title: opportunity.title,
      summary: opportunity.summary,
      targetAudience: opportunity.targetAudience,
      intent: opportunity.intent,
      informationNeeded: opportunity.informationNeeded,
      templateInputs: (opportunity.templateInputs ?? {}) as TemplateInputs,
      keywords: opportunity.keywords.map((k) => ({ term: k.keyword.term, isPrimary: k.isPrimary, searchVolume: k.keyword.searchVolume })),
    },
    template,
    internalLinkCandidates: [
      ...publishedPages.map((p) => ({ title: p.title, url: p.publishedUrl!, status: "published" as const })),
      ...planned,
    ],
  });

  return {
    brief,
    opportunity: {
      id: opportunity.id,
      status: opportunity.status,
      pageId: opportunity.pageId,
      title: opportunity.title,
      primaryKeywordId: opportunity.keywords.find((k) => k.isPrimary)?.keyword.id ?? null,
      templateKey: opportunity.templateKey,
    },
    website: { id: website.id, clientWorkspaceId: website.clientWorkspaceId },
  };
}

const PAGE_TYPE_BY_TEMPLATE: Record<string, PageType> = {
  "service-location": "LOCATION_PAGE",
  "use-case": "LANDING_PAGE",
  comparison: "OTHER",
};

/**
 * Returns the opportunity's page, creating a draft if it has none. Safe to
 * call repeatedly and concurrently: the opportunity is linked only if it
 * still has no page, and a losing concurrent draft is discarded.
 */
export async function ensurePageForOpportunity(
  organizationId: string,
  context: Awaited<ReturnType<typeof loadGenerationContext>>,
): Promise<string> {
  if (context.opportunity.pageId) return context.opportunity.pageId;
  const db = getDb();

  return db.$transaction(async (tx) => {
    const page = await tx.page.create({
      data: {
        organizationId,
        websiteId: context.website.id,
        title: context.opportunity.title,
        slug: context.brief.page.suggestedSlug || slugify(context.opportunity.title),
        templateKey: context.opportunity.templateKey,
        pageType: PAGE_TYPE_BY_TEMPLATE[context.opportunity.templateKey] ?? "OTHER",
        keywordId: context.opportunity.primaryKeywordId,
        status: "DRAFT",
      },
    });
    const { count } = await tx.seoOpportunity.updateMany({
      where: { id: context.opportunity.id, organizationId, pageId: null },
      data: { pageId: page.id },
    });
    if (count === 1) return page.id;

    // Someone else linked a page first: use theirs.
    await tx.page.delete({ where: { id: page.id } });
    const current = await tx.seoOpportunity.findFirstOrThrow({ where: { id: context.opportunity.id, organizationId }, select: { pageId: true } });
    return current.pageId!;
  });
}

/** Moves an accepted opportunity to in progress when work starts. */
export async function markOpportunityInProgress(organizationId: string, opportunityId: string) {
  await getDb().seoOpportunity.updateMany({
    where: { id: opportunityId, organizationId, status: "ACCEPTED" },
    data: { status: "IN_PROGRESS" },
  });
}
