import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { LightbulbIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import { PAGE_TEMPLATES, templateName } from "@/lib/page-templates";
import { PRIORITY_LABELS, STATUS_LABELS } from "@/lib/opportunities/status";
import { requirePageAuth } from "@/server/auth/guards";
import { listOpportunities } from "@/server/opportunities/opportunity.service";
import { listWebsites } from "@/server/websites/website.service";
import { IntentBadge, PriorityBadge, StatusBadge } from "./_components/badges";
import { OpportunityFilters } from "./_components/opportunity-filters";

const nav = getNavItem("/dashboard/opportunities");

export const metadata: Metadata = { title: nav.title };

const numberFormat = new Intl.NumberFormat("en");

export default async function OpportunitiesPage({ searchParams }: PageProps<"/dashboard/opportunities">) {
  const ctx = await requirePageAuth();
  const query = await searchParams;
  const filters = {
    websiteId: typeof query.website === "string" ? query.website : undefined,
    status: typeof query.status === "string" ? query.status : undefined,
    priority: typeof query.priority === "string" ? query.priority : undefined,
    templateKey: typeof query.template === "string" ? query.template : undefined,
  };
  const [opportunities, websites] = await Promise.all([listOpportunities(ctx, filters), listWebsites(ctx)]);
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader title={nav.title} description={nav.description} />

      {websites.length > 0 && (
        <Suspense fallback={<Skeleton className="h-9 w-full" />}>
          <OpportunityFilters
            filters={[
              { name: "website", label: "Websites", options: websites.map((w) => ({ value: w.id, label: w.name })) },
              { name: "status", label: "Statuses", options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })) },
              { name: "priority", label: "Priorities", options: Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label })) },
              { name: "template", label: "Page types", options: PAGE_TEMPLATES.map((t) => ({ value: t.key, label: t.name })) },
            ]}
          />
        </Suspense>
      )}

      {opportunities.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={LightbulbIcon}
            title="No opportunities match these filters"
            action={
              <Button variant="outline" render={<Link href="/dashboard/opportunities" />} nativeButton={false}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={LightbulbIcon}
            title="No opportunities yet"
            description="Open a website to group its keywords into opportunities, or generate Service + Location pages from its profile."
            action={
              <Button variant="outline" render={<Link href="/dashboard/websites" />} nativeButton={false}>
                Go to websites
              </Button>
            }
          />
        )
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <caption className="sr-only">Opportunities, highest priority first</caption>
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Opportunity</th>
                <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Intent</th>
                <th scope="col" className="px-3 py-2 font-medium">Priority</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {opportunities.map((o) => {
                const primary = o.keywords[0]?.keyword;
                return (
                  <tr key={o.id} className="hover:bg-muted/30">
                    <td className="max-w-md px-3 py-2">
                      <Link href={`/dashboard/opportunities/${o.id}`} className="block font-medium hover:underline">
                        {o.title}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">
                        {templateName(o.templateKey)} · {o.website.name}
                        {primary && ` · "${primary.term}"`}
                        {o._count.keywords > 1 && ` +${o._count.keywords - 1}`}
                        {primary?.searchVolume != null && ` · ${numberFormat.format(primary.searchVolume)}/mo`}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 md:table-cell"><IntentBadge intent={o.intent} /></td>
                    <td className="px-3 py-2"><PriorityBadge priority={o.priority} /></td>
                    <td className="px-3 py-2"><StatusBadge status={o.status} /></td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{o.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
