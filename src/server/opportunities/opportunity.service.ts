import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { serviceLocationTemplate } from "@/lib/page-templates";
import { canTransition, isEditableStatus, STATUS_LABELS } from "@/lib/opportunities/status";
import { computeOpportunityScore } from "@/lib/opportunities/scoring";
import {
  combinationInputSchema,
  opportunityFiltersSchema,
  opportunityInputSchema,
  priorityChangeSchema,
  statusChangeSchema,
  type OpportunityInput,
} from "@/lib/validation/opportunity";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize, can } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { getWebsite } from "@/server/websites/website.service";

/**
 * SEO opportunities: proposed pages for a website.
 *   view                    content:view     (everyone)
 *   create / edit / group   content:create / content:edit  (editors and up)
 *   status and priority     content:approve  (admins and owners)
 * Every query is scoped to ctx.organizationId.
 */

const listSelect = {
  id: true,
  title: true,
  templateKey: true,
  intent: true,
  status: true,
  priority: true,
  score: true,
  updatedAt: true,
  website: { select: { id: true, name: true, domain: true } },
  _count: { select: { keywords: true } },
  keywords: {
    where: { isPrimary: true },
    take: 1,
    select: { keyword: { select: { term: true, searchVolume: true } } },
  },
} satisfies Prisma.SeoOpportunitySelect;

export async function listOpportunities(ctx: AuthContext, rawFilters: unknown = {}) {
  authorize(ctx, "content:view");
  const filters = opportunityFiltersSchema.parse(rawFilters);
  return getDb().seoOpportunity.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(filters.websiteId ? { websiteId: filters.websiteId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(filters.templateKey ? { templateKey: filters.templateKey } : {}),
    },
    orderBy: [{ priority: "asc" }, { score: "desc" }, { createdAt: "desc" }],
    take: 500,
    select: listSelect,
  });
}

export async function getOpportunity(ctx: AuthContext, opportunityId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(opportunityId).success) throw new NotFoundError("Opportunity");

  const opportunity = await getDb().seoOpportunity.findFirst({
    where: { id: opportunityId, organizationId: ctx.organizationId },
    include: {
      website: {
        select: {
          id: true,
          name: true,
          domain: true,
          baseUrl: true,
          targetAudience: true,
          clientWorkspace: { select: { id: true, name: true } },
        },
      },
      createdBy: { select: { name: true, email: true } },
      keywords: {
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        select: {
          isPrimary: true,
          keyword: {
            select: { id: true, term: true, intent: true, searchVolume: true, difficulty: true, cpc: true },
          },
        },
      },
    },
  });
  if (!opportunity) throw new NotFoundError("Opportunity");
  return opportunity;
}

/** Keyword and opportunity counts for a website's overview. */
export async function getWebsiteSeoSummary(ctx: AuthContext, websiteId: string) {
  const website = await getWebsite(ctx, websiteId);
  const db = getDb();
  const [keywords, byStatus] = await Promise.all([
    db.keyword.count({ where: { websiteId: website.id, organizationId: ctx.organizationId } }),
    db.seoOpportunity.groupBy({
      by: ["status"],
      where: { websiteId: website.id, organizationId: ctx.organizationId },
      _count: true,
    }),
  ]);
  const opportunities = byStatus.reduce((sum, s) => sum + s._count, 0);
  const active = byStatus
    .filter((s) => s.status === "OPEN" || s.status === "ACCEPTED" || s.status === "IN_PROGRESS")
    .reduce((sum, s) => sum + s._count, 0);
  return { keywords, opportunities, active };
}

export async function createOpportunity(ctx: AuthContext, websiteId: string, input: unknown) {
  authorize(ctx, "content:create");
  const website = await getWebsite(ctx, websiteId);
  const data = opportunityInputSchema.parse(input);
  const keywords = await loadWebsiteKeywords(ctx, website.id, data.keywordIds);

  try {
    return await getDb().$transaction(async (tx) => {
      const opportunity = await tx.seoOpportunity.create({
        data: {
          organizationId: ctx.organizationId,
          websiteId: website.id,
          createdById: ctx.userId,
          ...toColumns(data, keywords),
          // Priority is an admin decision; editors' proposals start at MEDIUM.
          priority: can(ctx, "content:approve") ? data.priority : "MEDIUM",
        },
      });
      await linkKeywords(tx, ctx, website.id, opportunity.id, data);
      await recordAuditEvent(
        ctx,
        { action: "opportunity.created", entityType: "seo_opportunity", entityId: opportunity.id, metadata: { template: data.templateKey } },
        tx,
      );
      return opportunity;
    });
  } catch (error) {
    throw mapConflict(error);
  }
}

export async function updateOpportunity(ctx: AuthContext, opportunityId: string, input: unknown) {
  authorize(ctx, "content:edit");
  const existing = await getOpportunity(ctx, opportunityId);
  if (!isEditableStatus(existing.status)) {
    throw new ConflictError("Completed opportunities can't be edited. Reopen it first.");
  }
  const data = opportunityInputSchema.parse(input);
  const keywords = await loadWebsiteKeywords(ctx, existing.website.id, data.keywordIds);

  try {
    return await getDb().$transaction(async (tx) => {
      const opportunity = await tx.seoOpportunity.update({
        where: { id: existing.id },
        data: {
          ...toColumns(data, keywords),
          // Editors can't change priority through an edit.
          priority: can(ctx, "content:approve") ? data.priority : existing.priority,
        },
      });
      await tx.opportunityKeyword.deleteMany({ where: { opportunityId: existing.id } });
      await linkKeywords(tx, ctx, existing.website.id, existing.id, data);
      await recordAuditEvent(ctx, { action: "opportunity.updated", entityType: "seo_opportunity", entityId: existing.id }, tx);
      return opportunity;
    });
  } catch (error) {
    throw mapConflict(error);
  }
}

export async function changeOpportunityStatus(ctx: AuthContext, opportunityId: string, input: unknown) {
  authorize(ctx, "content:approve");
  const { status } = statusChangeSchema.parse(input);
  const existing = await getOpportunity(ctx, opportunityId);
  if (existing.status === status) return existing;
  if (!canTransition(existing.status, status)) {
    throw new ConflictError(
      `Can't change an opportunity from ${STATUS_LABELS[existing.status]} to ${STATUS_LABELS[status]}`,
    );
  }

  return getDb().$transaction(async (tx) => {
    // Guard against a concurrent change: only update if the status is still what we checked.
    const { count } = await tx.seoOpportunity.updateMany({
      where: { id: existing.id, status: existing.status },
      data: { status, resolvedAt: status === "COMPLETED" || status === "DISMISSED" ? new Date() : null },
    });
    if (count === 0) throw new ConflictError("This opportunity was just changed by someone else. Refresh and try again.");
    await recordAuditEvent(
      ctx,
      { action: "opportunity.status_changed", entityType: "seo_opportunity", entityId: existing.id, metadata: { from: existing.status, to: status } },
      tx,
    );
    return tx.seoOpportunity.findUniqueOrThrow({ where: { id: existing.id } });
  });
}

export async function changeOpportunityPriority(ctx: AuthContext, opportunityId: string, input: unknown) {
  authorize(ctx, "content:approve");
  const { priority } = priorityChangeSchema.parse(input);
  const existing = await getOpportunity(ctx, opportunityId);
  if (existing.priority === priority) return existing;

  return getDb().$transaction(async (tx) => {
    const updated = await tx.seoOpportunity.update({ where: { id: existing.id }, data: { priority } });
    await recordAuditEvent(
      ctx,
      { action: "opportunity.priority_changed", entityType: "seo_opportunity", entityId: existing.id, metadata: { from: existing.priority, to: priority } },
      tx,
    );
    return updated;
  });
}

/**
 * Creates one Service + Location opportunity per service × location pair.
 * Pairs that already exist for the website are skipped, so it's safe to
 * run again after adding services or locations.
 */
export async function createServiceLocationOpportunities(ctx: AuthContext, websiteId: string, input: unknown) {
  authorize(ctx, "content:create");
  const website = await getWebsite(ctx, websiteId);
  const { services, locations, intent, priority } = combinationInputSchema.parse(input);
  const template = serviceLocationTemplate;

  const candidates = services.flatMap((service) =>
    locations.map((location) => {
      const inputs = template.inputSchema.parse({ service, location });
      return { inputs, dedupeKey: `${template.key}:${template.identity(inputs)}` };
    }),
  );

  return getDb().$transaction(async (tx) => {
    const { count } = await tx.seoOpportunity.createMany({
      data: candidates.map(({ inputs, dedupeKey }) => ({
        organizationId: ctx.organizationId,
        websiteId: website.id,
        createdById: ctx.userId,
        templateKey: template.key,
        templateVersion: template.version,
        templateInputs: inputs,
        title: template.title(inputs),
        targetAudience: website.targetAudience,
        intent,
        priority: can(ctx, "content:approve") ? priority : "MEDIUM",
        informationNeeded: template.informationNeeded,
        dedupeKey,
      })),
      skipDuplicates: true,
    });
    const summary = { created: count, skipped: candidates.length - count };
    await recordAuditEvent(
      ctx,
      { action: "opportunity.combinations_created", entityType: "website", entityId: website.id, metadata: summary },
      tx,
    );
    return summary;
  });
}

/** Loads the given keywords, insisting they all belong to this website (and organisation). */
async function loadWebsiteKeywords(ctx: AuthContext, websiteId: string, keywordIds: string[]) {
  if (keywordIds.length === 0) return [];
  const keywords = await getDb().keyword.findMany({
    where: { id: { in: keywordIds }, websiteId, organizationId: ctx.organizationId },
    select: { id: true, searchVolume: true, difficulty: true },
  });
  if (keywords.length !== keywordIds.length) {
    throw new ValidationError("Some of the selected keywords don't belong to this website");
  }
  return keywords;
}

function toColumns(data: OpportunityInput, keywords: { searchVolume: number | null; difficulty: number | null }[]) {
  const { template, templateInputs } = data;
  return {
    templateKey: template.key,
    templateVersion: template.version,
    templateInputs,
    title: data.title ?? template.title(templateInputs),
    summary: data.summary,
    targetAudience: data.targetAudience,
    intent: data.intent,
    informationNeeded: data.informationNeeded,
    dedupeKey: `${template.key}:${template.identity(templateInputs)}`,
    score: computeOpportunityScore(keywords),
  };
}

async function linkKeywords(
  tx: Prisma.TransactionClient,
  ctx: AuthContext,
  websiteId: string,
  opportunityId: string,
  data: OpportunityInput,
) {
  if (data.keywordIds.length === 0) return;
  await tx.opportunityKeyword.createMany({
    data: data.keywordIds.map((keywordId) => ({
      organizationId: ctx.organizationId,
      websiteId,
      opportunityId,
      keywordId,
      isPrimary: keywordId === data.primaryKeywordId,
    })),
  });
}

function mapConflict(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return new ConflictError("This page has already been proposed for this website");
  }
  return error;
}
