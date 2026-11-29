import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { MemberRole } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { slugify } from "@/lib/slug";
import type { IdentityOrganization, IdentityUser, ProviderOrgRole } from "./clerk";

/**
 * Mirrors users, organisations and memberships from the auth provider into
 * our database. Called from webhooks and, as a fallback, on first request.
 * Every function is idempotent.
 *
 * Role mapping: the provider only knows "admin" and "member". Provider
 * admins are our OWNERs. Everyone else starts as VIEWER (least privilege)
 * and is promoted inside the app.
 */

export async function upsertUser(identity: IdentityUser) {
  const data = { email: identity.email, name: identity.name, imageUrl: identity.imageUrl };
  return getDb().user.upsert({
    where: { externalId: identity.externalId },
    create: { externalId: identity.externalId, ...data },
    update: data,
  });
}

/**
 * Creates the user if we haven't seen them, without overwriting an existing
 * profile. For events that carry only partial user data (e.g. memberships).
 */
export async function ensureUser(identity: IdentityUser) {
  return getDb().user.upsert({
    where: { externalId: identity.externalId },
    create: {
      externalId: identity.externalId,
      email: identity.email,
      name: identity.name,
      imageUrl: identity.imageUrl,
    },
    update: {},
  });
}

export async function upsertOrganization(identity: IdentityOrganization) {
  const db = getDb();
  const existing = await db.organization.findUnique({ where: { externalId: identity.externalId } });
  if (existing) {
    return db.organization.update({ where: { id: existing.id }, data: { name: identity.name } });
  }

  const baseSlug = identity.slug ?? slugify(identity.name);
  try {
    return await db.organization.create({
      data: { externalId: identity.externalId, name: identity.name, slug: baseSlug },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Another request created it concurrently, or the slug is taken.
    const raced = await db.organization.findUnique({ where: { externalId: identity.externalId } });
    if (raced) return raced;
    const suffix = identity.externalId.slice(-6).toLowerCase();
    return db.organization.create({
      data: { externalId: identity.externalId, name: identity.name, slug: `${baseSlug}-${suffix}` },
    });
  }
}

/** Applies a provider role to our membership, creating it if needed. */
export async function syncMembership(
  organizationId: string,
  userId: string,
  providerRole: ProviderOrgRole,
) {
  const db = getDb();
  const existing = await db.membership.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
  });

  if (!existing) {
    const role: MemberRole = providerRole === "admin" ? "OWNER" : "VIEWER";
    try {
      return await db.membership.create({ data: { organizationId, userId, role } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return db.membership.findUniqueOrThrow({
        where: { organizationId_userId: { organizationId, userId } },
      });
    }
  }

  const nextRole = reconcileRole(existing.role, providerRole);
  if (nextRole === existing.role) return existing;
  return db.membership.update({ where: { id: existing.id }, data: { role: nextRole } });
}

/**
 * Provider admin ⇒ OWNER. A provider demotion of an OWNER ⇒ VIEWER.
 * Any other role is managed in-app and left alone.
 */
export function reconcileRole(current: MemberRole, providerRole: ProviderOrgRole): MemberRole {
  if (providerRole === "admin") return "OWNER";
  if (current === "OWNER") return "VIEWER";
  return current;
}

export async function removeMembership(externalOrgId: string, externalUserId: string) {
  await getDb().membership.deleteMany({
    where: {
      organization: { externalId: externalOrgId },
      user: { externalId: externalUserId },
    },
  });
}

export async function deleteUser(externalUserId: string) {
  // Memberships cascade; authored history (versions, audit) is kept with the user nulled.
  await getDb().user.deleteMany({ where: { externalId: externalUserId } });
}

/**
 * When an organisation is deleted at the provider, unlink it instead of
 * deleting: nobody can reach it any more, but its data isn't destroyed by a
 * single webhook. Permanent deletion is a separate, deliberate step.
 */
export async function unlinkOrganization(externalOrgId: string) {
  const db = getDb();
  await db.$transaction(async (tx) => {
    const org = await tx.organization.findUnique({ where: { externalId: externalOrgId } });
    if (!org) return;
    await tx.membership.deleteMany({ where: { organizationId: org.id } });
    await tx.organization.update({ where: { id: org.id }, data: { externalId: null } });
    await tx.auditEvent.create({
      data: {
        organizationId: org.id,
        actorType: "SYSTEM",
        action: "organization.unlinked",
        entityType: "organization",
        entityId: org.id,
        metadata: { externalOrgId, reason: "deleted at auth provider" },
      },
    });
  });
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
