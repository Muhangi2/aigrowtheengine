import type { MemberRole } from "@/generated/prisma/enums";

/**
 * Who is making the request, resolved on the server from the verified
 * session. Business logic receives this object and nothing else about auth.
 *
 * `organizationId` always comes from the session (the signed-in user's
 * active organisation, checked against our membership table), never from
 * request input.
 */
export type AuthContext = {
  userId: string;
  organizationId: string;
  membershipId: string;
  role: MemberRole;
};

/** The verified identity from the auth provider, before tenant resolution. */
export type IdentitySession = {
  externalUserId: string;
  /** The user's active organisation at the auth provider, if any. */
  externalOrgId: string | null;
};
