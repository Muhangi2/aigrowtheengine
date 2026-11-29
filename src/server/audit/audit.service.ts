import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import type { AuthContext } from "@/server/auth/types";

type AuditInput = {
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
};

/** Records an action taken by the current member. Pass `tx` to join a transaction. */
export async function recordAuditEvent(
  ctx: AuthContext,
  input: AuditInput,
  tx: Prisma.TransactionClient = getDb(),
) {
  await tx.auditEvent.create({
    data: {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata ?? {},
    },
  });
}

/** Records an action taken by the system (a background job, a schedule). */
export async function recordSystemAuditEvent(
  organizationId: string,
  input: AuditInput,
  tx: Prisma.TransactionClient = getDb(),
) {
  await tx.auditEvent.create({
    data: {
      organizationId,
      actorType: "SYSTEM",
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata ?? {},
    },
  });
}
