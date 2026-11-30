import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FileTextIcon, GlobeIcon, SearchIcon, UsersIcon } from "@/components/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { getNavItem } from "@/config/navigation";
import { requirePageAuth } from "@/server/auth/guards";
import { getDashboardOverview } from "@/server/dashboard/dashboard.service";
import { getMyOrganizationUsage } from "@/server/usage/usage.service";
import { GettingStarted } from "./_components/getting-started";
import { SystemStatus, SystemStatusSkeleton } from "./_components/system-status";
import { UsageCard } from "./_components/usage-card";
import { can } from "@/server/auth/authorize";

const nav = getNavItem("/dashboard");

export const metadata: Metadata = { title: nav.title };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export default async function DashboardPage() {
  const ctx = await requirePageAuth();
  const [{ counts, recentWebsites }, usage] = await Promise.all([getDashboardOverview(ctx), getMyOrganizationUsage(ctx)]);

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description={nav.description} />

      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Businesses" icon={UsersIcon} value={counts.clients} hint="Businesses and brands" />
        <StatCard label="Websites" icon={GlobeIcon} value={counts.websites} hint="Across all businesses" />
        <StatCard label="Published pages" icon={FileTextIcon} value={counts.publishedPages} hint="Live on your sites" />
        <StatCard label="Tracked keywords" icon={SearchIcon} value={counts.trackedKeywords} hint="Across all websites" />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <GettingStarted clients={counts.clients} websites={counts.websites} />
          <Card>
            <CardHeader>
              <CardTitle>Recently updated websites</CardTitle>
              <CardDescription>The latest changes to your websites.</CardDescription>
            </CardHeader>
            <CardContent>
              {recentWebsites.length === 0 ? (
                <p className="text-sm text-muted-foreground">No websites yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {recentWebsites.map((website) => (
                    <li key={website.id} className="flex items-center justify-between gap-4 py-2">
                      <Link href={`/dashboard/websites/${website.id}`} className="min-w-0 hover:underline">
                        <span className="block truncate font-medium">{website.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {website.domain} · {website.clientWorkspace.name}
                        </span>
                      </Link>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {dateFormat.format(website.updatedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-4">
          <UsageCard usage={usage} showBillingLink={can(ctx, "billing:manage")} />
          <Suspense fallback={<SystemStatusSkeleton />}>
            <SystemStatus />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
