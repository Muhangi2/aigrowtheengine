import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { slugify } from "@/lib/slug";
import { workspaceInputSchema } from "@/lib/validation/website";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";

/**
 * Client workspaces. Every query is scoped to ctx.organizationId, which
 * comes from the verified session, so one agency can never read or write
 * another's workspaces. Unknown input keys (e.g. a smuggled organizationId)
 * are stripped by the schema.
 */

export async function listWorkspaces(ctx: AuthContext) {
  authorize(ctx, "content:view");
  return getDb().clientWorkspace.findMany({
    where: { organizationId: ctx.organizationId, status: "ACTIVE" },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      createdAt: true,
      _count: { select: { websites: true } },
    },
  });
}

/** Throws NotFoundError for missing IDs and for other organisations' IDs alike. */
export async function getWorkspace(ctx: AuthContext, workspaceId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(workspaceId).success) throw new NotFoundError("Client workspace");

  const workspace = await getDb().clientWorkspace.findFirst({
    where: { id: workspaceId, organizationId: ctx.organizationId },
    include: { _count: { select: { websites: true } } },
  });
  if (!workspace) throw new NotFoundError("Client workspace");
  return workspace;
}

export async function createWorkspace(ctx: AuthContext, input: unknown) {
  authorize(ctx, "workspaces:manage");
  const data = workspaceInputSchema.parse(input);

  try {
    return await getDb().$transaction(async (tx) => {
      const workspace = await tx.clientWorkspace.create({
        data: { organizationId: ctx.organizationId, slug: slugify(data.name), ...data },
      });
      await recordAuditEvent(
        ctx,
        { action: "workspace.created", entityType: "client_workspace", entityId: workspace.id, metadata: { name: data.name } },
        tx,
      );
      return workspace;
    });
  } catch (error) {
    throw mapConflict(error);
  }
}

/** Renames or re-describes a workspace. The slug stays stable so links don't break. */
export async function updateWorkspace(ctx: AuthContext, workspaceId: string, input: unknown) {
  authorize(ctx, "workspaces:manage");
  const existing = await getWorkspace(ctx, workspaceId);
  const data = workspaceInputSchema.parse(input);

  return getDb().$transaction(async (tx) => {
    const workspace = await tx.clientWorkspace.update({ where: { id: existing.id }, data });
    await recordAuditEvent(
      ctx,
      {
        action: "workspace.updated",
        entityType: "client_workspace",
        entityId: workspace.id,
        metadata: { changed: changedKeys(existing, data) },
      },
      tx,
    );
    return workspace;
  });
}

function mapConflict(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return new ConflictError("A client with this name already exists");
  }
  return error;
}

function changedKeys(before: Record<string, unknown>, after: Record<string, unknown>) {
  return Object.keys(after).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}
