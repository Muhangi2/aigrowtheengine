import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3Icon, InfoIcon, TrendingDownIcon, TrendingUpIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendChart } from "@/components/analytics/trend-chart";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import type { RecommendationKind } from "@/lib/analytics/recommendations";
import { cn } from "@/lib/utils";
import { requirePageAuth } from "@/server/auth/guards";
import { getAnalyticsOverview, type Totals } from "@/server/analytics/analytics.service";
import { getSearchConsoleConnection } from "@/server/google/connection.service";
import { listWebsites } from "@/server/websites/website.service";
import { OpportunityFilters } from "../opportunities/_components/opportunity-filters";

const nav = getNavItem("/dashboard/analytics");

export const metadata: Metadata = { title: nav.title };

const num = new Intl.NumberFormat("en");
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const pos = (n: number | null) => (n === null ? "—" : n.toFixed(1));

const REC_LABELS: Record<RecommendationKind, string> = {
  declining: "Clicks dropped",
  low_ctr: "Seen often, rarely clicked",
  striking_distance: "Just off page one",
  no_data: "No search data yet",
};

/** Change vs the previous period. For position, lower is better. */
function Delta({ now, before, kind }: { now: number | null; before: number | null; kind: "count" | "rate" | "position" }) {
  if (now === null || before === null || before === 0) return <span className="text-xs text-muted-foreground">No earlier data</span>;
  const diff = kind === "position" ? before - now : (now - before) / before;
  const better = diff > 0;
  const label = kind === "position" ? `${Math.abs(diff).toFixed(1)} ${better ? "higher" : "lower"}` : `${Math.abs(diff * 100).toFixed(0)}%`;
  if (Math.abs(diff) < (kind === "position" ? 0.05 : 0.005)) return <span className="text-xs text-muted-foreground">No change</span>;
  const Icon = better ? TrendingUpIcon : TrendingDownIcon;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Icon className={cn("size-3.5", better ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")} aria-hidden />
      {label} vs previous period
    </span>
  );
}

function Tile({ label, value, delta }: { label: string; value: string; delta?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        {delta}
      </CardContent>
    </Card>
  );
}

export default async function AnalyticsPage({ searchParams }: PageProps<"/dashboard/analytics">) {
  const ctx = await requirePageAuth();
  const query = await searchParams;
  const websites = await listWebsites(ctx);

  if (websites.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title={nav.title} description={nav.description} />
        <EmptyState icon={BarChart3Icon} title="No websites yet" description="Add a client website and connect Google Search Console to see search performance." />
      </div>
    );
  }

  const connections = await Promise.all(websites.map(async (w) => ({ website: w, connection: await getSearchConsoleConnection(ctx, w.id) })));
  const requested = typeof query.website === "string" ? query.website : null;
  const selected =
    connections.find((c) => c.website.id === requested) ?? connections.find((c) => c.connection.propertyUrl) ?? connections[0];
  const overview = await getAnalyticsOverview(ctx, selected.website.id, { days: query.days });

  const filters = (
    <Suspense fallback={<Skeleton className="h-9 w-full" />}>
      <OpportunityFilters
        filters={[
          { name: "website", label: "Websites", options: websites.map((w) => ({ value: w.id, label: w.name })) },
          { name: "days", label: "Periods", options: [{ value: "7", label: "Last 7 days" }, { value: "28", label: "Last 28 days (default)" }, { value: "90", label: "Last 90 days" }] },
        ]}
      />
    </Suspense>
  );

  const availability = (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <InfoIcon className="size-4" aria-hidden />
          What this data shows
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">
        <p>
          <span className="font-medium text-foreground">Available:</span> clicks, impressions, CTR and average position from Google Search Console, for Google web search,
          {overview.hasData ? ` up to ${overview.period.end}` : ""}. Search Console reports final data with a delay of about two to three days.
        </p>
        <p>
          <span className="font-medium text-foreground">Not available:</span> indexing status. A page without search data may be new, not yet indexed, or not appearing in results; this data can&apos;t tell which. Use URL Inspection in Search Console to check.
        </p>
        <p>Query details exclude searches Google anonymises for privacy, so they don&apos;t add up to the totals. These figures describe past performance and don&apos;t predict or guarantee rankings or traffic.</p>
      </CardContent>
    </Card>
  );

  if (!overview.hasData) {
    const c = selected.connection;
    return (
      <div className="space-y-6">
        <PageHeader title={nav.title} description={nav.description} />
        {filters}
        <EmptyState
          icon={BarChart3Icon}
          title={!c.connected ? "Search Console isn't connected" : !c.propertyUrl ? "Choose a Search Console property" : c.status !== "ACTIVE" ? "Reconnect Search Console" : "No data synced yet"}
          description={
            !c.connected || !c.propertyUrl || c.status !== "ACTIVE"
              ? `Set it up on the ${selected.website.name} website page.`
              : "The first sync imports the last 90 days. It runs daily, or start one from the website page."
          }
          action={
            <Button variant="outline" render={<Link href={`/dashboard/websites/${selected.website.id}`} />} nativeButton={false}>
              Open website
            </Button>
          }
        />
        {availability}
      </div>
    );
  }

  const { totals: t, previousTotals: p } = overview as { totals: Totals; previousTotals: Totals };

  return (
    <div className="space-y-6">
      <PageHeader
        title={nav.title}
        description={`Google search performance for ${overview.website.name}, ${overview.period.start} to ${overview.period.end}.`}
      />
      {filters}

      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Tile label="Published pages" value={num.format(overview.publishedPages)} delta={<span className="text-xs text-muted-foreground">{overview.publishedWithoutData} without search data</span>} />
        <Tile label="Clicks" value={num.format(t.clicks)} delta={<Delta now={t.clicks} before={p.clicks} kind="count" />} />
        <Tile label="Impressions" value={num.format(t.impressions)} delta={<Delta now={t.impressions} before={p.impressions} kind="count" />} />
        <Tile label="CTR" value={pct(t.ctr)} delta={<Delta now={t.ctr} before={p.impressions ? p.ctr : null} kind="rate" />} />
        <Tile label="Average position" value={pos(t.position)} delta={<Delta now={t.position} before={p.position} kind="position" />} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent>
            <TrendChart title="Clicks" points={overview.series.map((s) => ({ date: s.date, value: s.clicks }))} />
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <TrendChart title="Impressions" points={overview.series.map((s) => ({ date: s.date, value: s.impressions }))} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pages that may need improvement</CardTitle>
          <CardDescription>Based on rules over past Search Console data. Worth a look; not a prediction.</CardDescription>
        </CardHeader>
        <CardContent>
          {overview.recommendations.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing flagged for this period.</p>
          ) : (
            <ul className="divide-y text-sm">
              {overview.recommendations.slice(0, 15).map((r) => (
                <li key={`${r.kind}-${r.pageId ?? r.url}`} className="space-y-1 py-3">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium">{REC_LABELS[r.kind]}</span>
                    {r.pageId ? (
                      <Link href={`/dashboard/pages/${r.pageId}`} className="font-medium underline-offset-4 hover:underline">
                        {r.title ?? r.url}
                      </Link>
                    ) : (
                      <span className="font-medium break-all">{r.url}</span>
                    )}
                  </p>
                  <p className="text-muted-foreground">{r.finding}</p>
                  <p className="text-xs">→ {r.suggestion}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Top pages</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Pages by clicks</caption>
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 font-medium">Page</th>
                  <th scope="col" className="py-2 text-right font-medium">Clicks</th>
                  <th scope="col" className="py-2 text-right font-medium">Impr.</th>
                  <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">CTR</th>
                  <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">Pos.</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {overview.pages.slice(0, 20).map((pg) => (
                  <tr key={pg.url}>
                    <td className="max-w-xs truncate py-2">
                      {pg.pageId ? (
                        <Link href={`/dashboard/pages/${pg.pageId}`} className="hover:underline">
                          {pg.title ?? pg.url}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground" title="Not a page managed in AI Growth Engine">
                          {pg.url.replace(/^https?:\/\/[^/]+/, "") || "/"}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">{num.format(pg.clicks)}</td>
                    <td className="py-2 text-right tabular-nums">{num.format(pg.impressions)}</td>
                    <td className="hidden py-2 text-right tabular-nums sm:table-cell">{pct(pg.ctr)}</td>
                    <td className="hidden py-2 text-right tabular-nums sm:table-cell">{pos(pg.position)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Top queries</CardTitle>
            <CardDescription>Where available. Anonymised queries are excluded.</CardDescription>
          </CardHeader>
          <CardContent>
            {overview.queries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No query data for this period.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {overview.queries.slice(0, 15).map((q) => (
                  <li key={q.query} className="flex justify-between gap-2">
                    <span className="truncate">{q.query}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {num.format(q.clicks)} · {pos(q.position)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {availability}
    </div>
  );
}
