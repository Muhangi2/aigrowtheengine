import "server-only";
import { z } from "zod";
import { MemberRole } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import { setProviderMembershipAdmin } from "@/server/auth/clerk";
import type { AuthContext } from "@/server/auth/types";

/** Members of the current organisation. Any member can see the team. */
export async function listMembers(ctx: AuthContext) {
  return getDb().membership.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      role: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true, imageUrl: true } },
    },
  });
}

export const changeRoleSchema = z.object({
  membershipId: z.uuid(),
  role: z.enum(MemberRole),
});

/**
 * Changes a member's role. Owner-only. An organisation always keeps at
 * least one owner: owner rows are locked for the duration, so two owners
 * demoting each other at the same time can't both succeed.
 *
 * The provider (Clerk) is updated before our row. If our write then fails,
 * the provider's webhook brings our role back in line with it.
 */
export async function changeMemberRole(ctx: AuthContext, input: unknown) {
  authorize(ctx, "members:manage");
  const { membershipId, role } = changeRoleSchema.parse(input);

  return getDb().$transaction(async (tx) => {
    const membership = await tx.membership.findFirst({
      where: { id: membershipId, organizationId: ctx.organizationId },
      include: {
        user: { select: { externalId: true } },
        organization: { select: { externalId: true } },
      },
    });
    if (!membership) throw new NotFoundError("Member");
    if (membership.role === role) return membership;

    if (membership.role === "OWNER") {
      const owners = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM memberships
        WHERE organization_id = ${ctx.organizationId}::uuid AND role = 'OWNER'
        FOR UPDATE
      `;
      if (owners.length <= 1) {
        throw new ConflictError("An organization must have at least one owner");
      }
    }

    const ownershipChanged = (membership.role === "OWNER") !== (role === "OWNER");
    if (ownershipChanged && membership.organization.externalId && membership.user.externalId) {
      await setProviderMembershipAdmin(
        membership.organization.externalId,
        membership.user.externalId,
        role === "OWNER",
      );
    }

    const updated = await tx.membership.update({ where: { id: membership.id }, data: { role } });
    await recordAuditEvent(
      ctx,
      {
        action: "member.role_changed",
        entityType: "membership",
        entityId: membership.id,
        metadata: { from: membership.role, to: role },
      },
      tx,
    );
    return updated;
  });
}
