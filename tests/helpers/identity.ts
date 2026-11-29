import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import type { MemberRole } from "@/generated/prisma/enums";
import type { IdentityOrganization, IdentityUser, ProviderOrgRole } from "@/server/auth/clerk";
import type { AuthContext, IdentitySession } from "@/server/auth/types";
import { db } from "./db";

/**
 * In-memory stand-in for Clerk. Test files install it with:
 *   vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
 */
export const identity = {
  session: null as IdentitySession | null,
  users: new Map<string, IdentityUser>(),
  orgs: new Map<string, IdentityOrganization>(),
  /** key: `${externalOrgId}:${externalUserId}` */
  memberships: new Map<string, ProviderOrgRole>(),
};

export const clerkMock = {
  getIdentitySession: vi.fn(async () => identity.session),
  fetchIdentityUser: vi.fn(async (id: string) => {
    const user = identity.users.get(id);
    if (!user) throw new Error(`Unknown Clerk user ${id}`);
    return user;
  }),
  fetchIdentityOrganization: vi.fn(async (id: string) => {
    const org = identity.orgs.get(id);
    if (!org) throw new Error(`Unknown Clerk org ${id}`);
    return org;
  }),
  fetchProviderMembershipRole: vi.fn(
    async (orgId: string, userId: string) => identity.memberships.get(`${orgId}:${userId}`) ?? null,
  ),
  setProviderMembershipAdmin: vi.fn(async () => {}),
  toProviderRole: (role: string): ProviderOrgRole => (role === "org:admin" ? "admin" : "member"),
};

export function resetIdentity() {
  identity.session = null;
  identity.users.clear();
  identity.orgs.clear();
  identity.memberships.clear();
  Object.values(clerkMock).forEach((fn) => {
    if (vi.isMockFunction(fn)) fn.mockClear();
  });
}

export function signInAs(externalUserId: string, externalOrgId: string | null) {
  identity.session = { externalUserId, externalOrgId };
}

export function signOut() {
  identity.session = null;
}

const uid = () => randomUUID().slice(0, 8);

/** An organisation linked to a (fake) Clerk organisation. */
export async function createLinkedOrganization(name = "Agency") {
  return db.organization.create({
    data: { name, slug: `org-${uid()}`, externalId: `org_${uid()}` },
  });
}

/** A user with a membership in `org`, plus the AuthContext they'd get. */
export async function createMember(
  org: { id: string; externalId: string | null },
  role: MemberRole,
) {
  const user = await db.user.create({
    data: { email: `${role.toLowerCase()}-${uid()}@example.com`, externalId: `user_${uid()}` },
  });
  const membership = await db.membership.create({
    data: { organizationId: org.id, userId: user.id, role },
  });
  const ctx: AuthContext = {
    userId: user.id,
    organizationId: org.id,
    membershipId: membership.id,
    role,
  };
  return { user, membership, ctx, externalUserId: user.externalId! };
}
