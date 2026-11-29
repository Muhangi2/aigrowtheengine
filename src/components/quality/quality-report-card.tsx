import { CheckCircle2Icon, CircleAlertIcon, OctagonXIcon, ShieldCheckIcon } from "@/components/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { REVIEW_STATUS_LABELS, type QualityCheck, type QualityReport } from "@/lib/quality";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

const STATUS_STYLE = {
  blocked: { icon: OctagonXIcon, className: "border-destructive/30 bg-destructive/5 text-destructive", text: "Fix the failed checks before this version can be submitted or approved." },
  needs_attention: { icon: CircleAlertIcon, className: "border-amber-500/30 bg-amber-500/5 text-amber-800 dark:text-amber-200", text: "No blocking problems, but a reviewer should look at the warnings." },
  ready_for_review: { icon: ShieldCheckIcon, className: "border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-200", text: "No detectable problems. It still needs a person to review and approve it." },
} as const;

function CheckItem({ check }: { check: QualityCheck }) {
  const Icon = check.status === "fail" ? OctagonXIcon : check.status === "warn" ? CircleAlertIcon : CheckCircle2Icon;
  const tone = check.status === "fail" ? "text-destructive" : check.status === "warn" ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400";
  return (
    <li className="flex gap-2">
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone)} aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{check.label}</p>
        <p className="text-muted-foreground">{check.message}</p>
        {check.details && check.details.length > 0 && (
          <ul className="space-y-0.5 border-l pl-2 text-xs text-muted-foreground">
            {check.details.map((d, i) => (
              <li key={i} className="break-words">
                {d}
              </li>
            ))}
          </ul>
        )}
        {check.suggestion && check.status !== "pass" && <p className="text-xs">→ {check.suggestion}</p>}
      </div>
    </li>
  );
}

/** The deterministic quality report for a version. */
export function QualityReportCard({ report, action }: { report: QualityReport | null; action?: React.ReactNode }) {
  if (!report) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Quality checks</CardTitle>
          <CardDescription>Not run on this version yet.</CardDescription>
        </CardHeader>
        {action && <CardContent>{action}</CardContent>}
      </Card>
    );
  }
  const style = STATUS_STYLE[report.status];
  const StatusIcon = style.icon;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="space-y-1">
          <CardTitle>Quality checks</CardTitle>
          <CardDescription>
            {report.summary.failed} failed · {report.summary.warnings} warnings · {report.summary.passed} passed
          </CardDescription>
        </div>
        {action}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className={cn("flex gap-2 rounded-lg border px-3 py-2", style.className)} role={report.status === "blocked" ? "alert" : undefined}>
          <StatusIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <span className="font-medium">{REVIEW_STATUS_LABELS[report.status]}.</span> {style.text}
          </p>
        </div>

        {report.failed.length > 0 && (
          <section aria-label="Failed checks" className="space-y-2">
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Failed</h3>
            <ul className="space-y-3">
              {report.failed.map((c) => (
                <CheckItem key={c.id} check={c} />
              ))}
            </ul>
          </section>
        )}

        {report.warnings.length > 0 && (
          <section aria-label="Warnings" className="space-y-2">
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Warnings</h3>
            <ul className="space-y-3">
              {report.warnings.map((c) => (
                <CheckItem key={c.id} check={c} />
              ))}
            </ul>
          </section>
        )}

        {report.passed.length > 0 && (
          <details className="group">
            <summary className="cursor-pointer text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Passed ({report.passed.length})
            </summary>
            <ul className="mt-2 space-y-3">
              {report.passed.map((c) => (
                <CheckItem key={c.id} check={c} />
              ))}
            </ul>
          </details>
        )}

        <p className="border-t pt-3 text-xs text-muted-foreground">
          Checked {dateFormat.format(new Date(report.generatedAt))}. {report.disclaimer}
        </p>
      </CardContent>
    </Card>
  );
}
