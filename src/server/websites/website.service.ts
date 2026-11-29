import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { websiteInputSchema, type WebsiteInput } from "@/lib/validation/website";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { getWorkspace } from "@/server/workspaces/workspace.service";
import { assertCanAddActiveWebsite } from "@/server/billing/entitlements.service";

/**
 * Websites and their business/brand profile. Reads need content:view;
 * creating and editing need websites:manage (admins and owners). All queries
 * are scoped to ctx.organizationId.
 */

const listSelect = {
  id: true,
  name: true,
  domain: true,
  baseUrl: true,
  platform: true,
  status: true,
  industry: true,
  updatedAt: true,
  clientWorkspace: { select: { id: true, name: true } },
  _count: { select: { keywords: true, opportunities: true } },
} satisfies Prisma.WebsiteSelect;

export async function listWebsites(ctx: AuthContext, filter: { workspaceId?: string } = {}) {
  authorize(ctx, "content:view");
  if (filter.workspaceId && !z.uuid().safeParse(filter.workspaceId).success) return [];

  return getDb().website.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(filter.workspaceId ? { clientWorkspaceId: filter.workspaceId } : {}),
    },
    orderBy: [{ name: "asc" }],
    select: listSelect,
  });
}

/** Throws NotFoundError for missing IDs and for other organisations' IDs alike. */
export async function getWebsite(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(websiteId).success) throw new NotFoundError("Website");

  const website = await getDb().website.findFirst({
    where: { id: websiteId, organizationId: ctx.organizationId },
    include: { clientWorkspace: { select: { id: true, name: true } } },
  });
  if (!website) throw new NotFoundError("Website");
  return website;
}

/** Adds a website to one of the organisation's client workspaces. */
export async function createWebsite(ctx: AuthContext, workspaceId: string, input: unknown) {
  authorize(ctx, "websites:manage");
  // Confirms the workspace belongs to this organisation (404 otherwise).
  const workspace = await getWorkspace(ctx, workspaceId);
  const data = websiteInputSchema.parse(input);

  try {
    return await getDb().$transaction(async (tx) => {
      // Plan limit on active websites (new websites start active).
      await assertCanAddActiveWebsite(ctx.organizationId, tx);
      const website = await tx.website.create({
        data: {
          organizationId: ctx.organizationId,
          clientWorkspaceId: workspace.id,
          ...toColumns(data),
        },
      });
      await recordAuditEvent(
        ctx,
        { action: "website.created", entityType: "website", entityId: website.id, metadata: { domain: website.domain } },
        tx,
      );
      return website;
    });
  } catch (error) {
    throw mapConflict(error);
  }
}

/**
 * Updates a website's settings and profile. The organisation and workspace
 * can't be changed through this (they aren't in the schema).
 */
export async function updateWebsite(ctx: AuthContext, websiteId: string, input: unknown) {
  authorize(ctx, "websites:manage");
  const existing = await getWebsite(ctx, websiteId);
  const columns = toColumns(websiteInputSchema.parse(input));

  try {
    return await getDb().$transaction(async (tx) => {
      const website = await tx.website.update({ where: { id: existing.id }, data: columns });
      const changed = (Object.keys(columns) as (keyof typeof columns)[]).filter(
        (key) => JSON.stringify(existing[key]) !== JSON.stringify(columns[key]),
      );
      await recordAuditEvent(
        ctx,
        { action: "website.updated", entityType: "website", entityId: website.id, metadata: { changed } },
        tx,
      );
      return website;
    });
  } catch (error) {
    throw mapConflict(error);
  }
}

/**
 * Activates, pauses or archives a website. Only active websites count
 * toward the plan limit; paused and archived ones keep their content.
 */
export async function setWebsiteStatus(ctx: AuthContext, websiteId: string, status: unknown) {
  authorize(ctx, "websites:manage");
  const parsed = z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]).parse(status);
  const existing = await getWebsite(ctx, websiteId);
  if (existing.status === parsed) return existing;
  return getDb().$transaction(async (tx) => {
    if (parsed === "ACTIVE") await assertCanAddActiveWebsite(ctx.organizationId, tx);
    const website = await tx.website.update({ where: { id: existing.id }, data: { status: parsed } });
    await recordAuditEvent(
      ctx,
      { action: "website.status_changed", entityType: "website", entityId: website.id, metadata: { from: existing.status, to: parsed } },
      tx,
    );
    return website;
  });
}

function toColumns(data: WebsiteInput) {
  return {
    name: data.name,
    baseUrl: data.url.baseUrl,
    domain: data.url.domain,
    platform: data.platform,
    defaultLanguage: data.language,
    defaultCountry: data.country,
    industry: data.industry,
    businessDescription: data.businessDescription,
    targetAudience: data.targetAudience,
    services: data.services,
    targetLocations: data.targetLocations,
    brandVoice: data.brandVoice,
    approvedFacts: data.approvedFacts,
  };
}

function mapConflict(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return new ConflictError("This domain has already been added to your organization");
  }
  return error;
}
