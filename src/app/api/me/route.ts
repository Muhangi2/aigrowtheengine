import { jsonOk } from "@/lib/api";
import { getDb } from "@/lib/db";
import { ROLE_PERMISSIONS } from "@/server/auth/permissions";
import { withAuth } from "@/server/auth/guards";

/** GET /api/me: the signed-in user, their active organisation, role and permissions. */
export const GET = withAuth(null, async (_request, { auth }) => {
  const db = getDb();
  const [user, organization] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { id: true, name: true, email: true, imageUrl: true },
    }),
    db.organization.findUniqueOrThrow({
      where: { id: auth.organizationId },
      select: { id: true, name: true, slug: true },
    }),
  ]);

  return jsonOk({
    user,
    organization,
    role: auth.role,
    permissions: [...ROLE_PERMISSIONS[auth.role]],
  });
});
