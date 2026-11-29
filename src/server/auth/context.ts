import "server-only";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { ForbiddenError, NoActiveOrganizationError, UnauthorizedError } from "@/lib/errors";
import {
  fetchIdentityOrganization,
  fetchIdentityUser,
  fetchProviderMembershipRole,
  getIdentitySession,
} from "./clerk";
import { syncMembership, upsertOrganization, upsertUser } from "./sync";
import type { AuthContext, IdentitySession } from "./types";

/**
 * Resolves the current request to an AuthContext, or throws:
 * - UnauthorizedError: not signed in
 * - NoActiveOrganizationError: signed in, no organisation selected
 * - ForbiddenError: the selected organisation isn't one the user belongs to
 *
 * The organisation comes only from the verified session token. Nothing
 * from the request body, query or URL is consulted.
 *
 * Memoised per request, so calling it from several components is cheap.
 */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  const session = await getIdentitySession();
  if (!session) throw new UnauthorizedError();
  if (!session.externalOrgId) throw new NoActiveOrganizationError();
  return resolveAuthContext(session as IdentitySession & { externalOrgId: string });
});

async function resolveAuthContext(
  session: IdentitySession & { externalOrgId: string },
): Promise<AuthContext> {
  const db = getDb();

  const membership = await db.membership.findFirst({
    where: {
      user: { externalId: session.externalUserId },
      organization: { externalId: session.externalOrgId },
    },
    select: { id: true, role: true, userId: true, organizationId: true },
  });
  if (membership) return toContext(membership);

  // Not mirrored yet (webhook delayed or not configured). Confirm with the
  // provider directly, never just the token, before granting access: the
  // token can outlive a membership that was just removed.
  const providerRole = await fetchProviderMembershipRole(
    session.externalOrgId,
    session.externalUserId,
  );
  if (!providerRole) {
    throw new ForbiddenError("You're not a member of this organization");
  }

  const [user, organization] = await Promise.all([
    fetchIdentityUser(session.externalUserId).then(upsertUser),
    fetchIdentityOrganization(session.externalOrgId).then(upsertOrganization),
  ]);
  return toContext(await syncMembership(organization.id, user.id, providerRole));
}

function toContext(m: { id: string; role: AuthContext["role"]; userId: string; organizationId: string }): AuthContext {
  return { membershipId: m.id, role: m.role, userId: m.userId, organizationId: m.organizationId };
}
