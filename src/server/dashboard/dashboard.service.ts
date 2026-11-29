import "server-only";
import { getDb } from "@/lib/db";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";

/** Headline numbers and recent activity for the current organisation. */
export async function getDashboardOverview(ctx: AuthContext) {
  authorize(ctx, "content:view");
  const db = getDb();
  const organizationId = ctx.organizationId;

  const [clients, websites, publishedPages, trackedKeywords, recentWebsites] = await Promise.all([
    db.clientWorkspace.count({ where: { organizationId, status: "ACTIVE" } }),
    db.website.count({ where: { organizationId } }),
    db.page.count({ where: { organizationId, status: "PUBLISHED" } }),
    db.keyword.count({ where: { organizationId, status: "ACTIVE" } }),
    db.website.findMany({
      where: { organizationId },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: {
        id: true,
        name: true,
        domain: true,
        updatedAt: true,
        clientWorkspace: { select: { id: true, name: true } },
      },
    }),
  ]);

  return { counts: { clients, websites, publishedPages, trackedKeywords }, recentWebsites };
}
