import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, FileTextIcon, GlobeIcon, SearchIcon, UsersIcon } from "@/components/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/shared/stat-card";
import { getNavItem } from "@/config/navigation";
import { requirePageAuth } from "@/server/auth/guards";
import { getDashboardOverview } from "@/server/dashboard/dashboard.service";
import { getMyOrganizationUsage } from "@/server/usage/usage.service";
import { GettingStarted } from "./_components/getting-started";
import { SystemStatus, SystemStatusSkeleton } from "./_components/system-status";
import { UsageCard } from "./_components/usage-card";
import { WelcomeBanner } from "./_components/welcome-banner";
import { can } from "@/server/auth/authorize";

const nav = getNavItem("/dashboard");

export const metadata: Metadata = { title: nav.title };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export default async function DashboardPage() {
  const ctx = await requirePageAuth();
  const [{ counts, recentWebsites }, usage] = await Promise.all([getDashboardOverview(ctx), getMyOrganizationUsage(ctx)]);

  return (
    <div className="space-y-6">
      <WelcomeBanner hasWebsites={counts.websites > 0} />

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
                <ul className="-mx-2 space-y-0.5 text-sm">
                  {recentWebsites.map((website) => (
                    <li key={website.id}>
                      <Link
                        href={`/dashboard/websites/${website.id}`}
                        className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted"
                      >
                        <span
                          aria-hidden
                          className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background font-medium uppercase"
                        >
                          {website.name.charAt(0)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{website.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {website.domain} · {website.clientWorkspace.name}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {dateFormat.format(website.updatedAt)}
                        </span>
                        <ArrowRightIcon
                          className="size-4 shrink-0 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                          aria-hidden
                        />
                      </Link>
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
