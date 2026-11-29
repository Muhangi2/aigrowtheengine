import "server-only";
import { auth, clerkClient } from "@clerk/nextjs/server";
import type { IdentitySession } from "./types";

/**
 * The only module that talks to Clerk. Everything else depends on the small
 * shapes below, so swapping or mocking the auth provider touches one file.
 */

export type IdentityUser = {
  externalId: string;
  email: string | null;
  name: string | null;
  imageUrl: string | null;
};

export type IdentityOrganization = {
  externalId: string;
  name: string;
  slug: string | null;
};

/** Clerk only distinguishes org admins from members; finer roles live in our DB. */
export type ProviderOrgRole = "admin" | "member";

const CLERK_ADMIN_ROLE = "org:admin";
const CLERK_MEMBER_ROLE = "org:member";

export function toProviderRole(clerkRole: string): ProviderOrgRole {
  return clerkRole === CLERK_ADMIN_ROLE ? "admin" : "member";
}

/** The verified session for this request, or null if signed out. */
export async function getIdentitySession(): Promise<IdentitySession | null> {
  const session = await auth();
  if (!session.isAuthenticated || !session.userId) return null;
  return { externalUserId: session.userId, externalOrgId: session.orgId ?? null };
}

export async function fetchIdentityUser(externalUserId: string): Promise<IdentityUser> {
  const user = await (await clerkClient()).users.getUser(externalUserId);
  return {
    externalId: user.id,
    email: user.primaryEmailAddress?.emailAddress.toLowerCase() ?? null,
    name: user.fullName,
    imageUrl: user.imageUrl || null,
  };
}

export async function fetchIdentityOrganization(externalOrgId: string): Promise<IdentityOrganization> {
  const org = await (await clerkClient()).organizations.getOrganization({
    organizationId: externalOrgId,
  });
  return { externalId: org.id, name: org.name, slug: org.slug || null };
}

/** The user's role in the organisation at Clerk, or null if not a member. */
export async function fetchProviderMembershipRole(
  externalOrgId: string,
  externalUserId: string,
): Promise<ProviderOrgRole | null> {
  const { data } = await (await clerkClient()).organizations.getOrganizationMembershipList({
    organizationId: externalOrgId,
    userId: [externalUserId],
    limit: 1,
  });
  return data[0] ? toProviderRole(data[0].role) : null;
}

/**
 * Keeps Clerk's admin flag in line with our OWNER role, so only owners can
 * manage members and organisation settings in Clerk's own UI.
 */
export async function setProviderMembershipAdmin(
  externalOrgId: string,
  externalUserId: string,
  isAdmin: boolean,
): Promise<void> {
  await (await clerkClient()).organizations.updateOrganizationMembership({
    organizationId: externalOrgId,
    userId: externalUserId,
    role: isAdmin ? CLERK_ADMIN_ROLE : CLERK_MEMBER_ROLE,
  });
}
