import { BarChart3Icon } from "@/components/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { getPagePerformance } from "@/server/analytics/analytics.service";

const num = new Intl.NumberFormat("en");

/** Last 28 days of Search Console data for a published page. */
export function SearchPerformanceCard({ data }: { data: Awaited<ReturnType<typeof getPagePerformance>> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3Icon className="size-4" aria-hidden />
          Search performance
        </CardTitle>
        <CardDescription>
          {data.available ? `Google Search Console, ${data.period.start} to ${data.period.end}.` : data.reason === "not_published" ? "Available once the page is published." : "Connect and sync Google Search Console for this website."}
        </CardDescription>
      </CardHeader>
      {data.available && (
        <CardContent className="space-y-3 text-sm">
          {!data.hasImpressions ? (
            <p className="text-muted-foreground">
              No search data for this page yet. That can mean it&apos;s new, not yet indexed, or not appearing in results; Search Console performance data can&apos;t tell which. Check it with URL Inspection in Search Console.
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3">
                {[
                  ["Clicks", num.format(data.totals.clicks)],
                  ["Impressions", num.format(data.totals.impressions)],
                  ["CTR", `${(data.totals.ctr * 100).toFixed(1)}%`],
                  ["Avg. position", data.totals.position?.toFixed(1) ?? "—"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {data.queries.length > 0 && (
                <div className="space-y-1 border-t pt-3">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Top queries (where available)</p>
                  <ul className="space-y-1">
                    {data.queries.map((q) => (
                      <li key={q.query} className="flex justify-between gap-2">
                        <span className="truncate">{q.query}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {num.format(q.clicks)} clicks · pos. {q.position?.toFixed(1) ?? "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs text-muted-foreground">Past performance only; it doesn&apos;t guarantee future rankings or traffic.</p>
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}
