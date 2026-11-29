import { ProgressBar } from "@/components/workflows/workflow-status";
import type { UsageSummary } from "@/server/usage/usage.service";

const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
const compact = new Intl.NumberFormat("en", { notation: "compact" });
const integer = new Intl.NumberFormat("en");

type Row = { label: string; used: number; limit: number | null; format: (n: number) => string };

export function usageRows(summary: UsageSummary): Row[] {
  const { totals, limits } = summary;
  return [
    { label: "Active websites", used: summary.activeWebsites, limit: limits.maxActiveWebsites, format: (n) => integer.format(n) },
    { label: "Pages generated", used: totals.pagesGenerated, limit: limits.maxPagesPerPeriod, format: (n) => integer.format(n) },
    { label: "AI cost (estimated)", used: totals.costUsd, limit: limits.maxAiCostPerPeriodUsd, format: (n) => money.format(n) },
    { label: "AI tokens", used: totals.tokens, limit: limits.maxTokensPerPeriod, format: (n) => compact.format(n) },
  ];
}

/** Usage against the plan's limits. Limits come from the plan in the database. */
export function UsageMeters({ summary }: { summary: UsageSummary }) {
  return (
    <div className="space-y-4">
      {usageRows(summary).map((row) => {
        const percent = row.limit === null ? null : row.limit > 0 ? Math.min(100, Math.round((row.used / row.limit) * 100)) : 100;
        const reached = row.limit !== null && row.used >= row.limit;
        return (
          <div key={row.label} className="space-y-1.5">
            <div className="flex justify-between gap-2 text-sm">
              <span>
                {row.label}
                {reached && <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">Limit reached</span>}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {row.format(row.used)} / {row.limit === null ? "unlimited" : row.format(row.limit)}
              </span>
            </div>
            {percent !== null && <ProgressBar value={percent} label={`${row.label}: ${percent}% of limit`} />}
          </div>
        );
      })}
    </div>
  );
}
