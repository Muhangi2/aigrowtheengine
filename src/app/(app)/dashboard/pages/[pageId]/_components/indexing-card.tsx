"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLinkIcon, RefreshCwIcon } from "@/components/icons";
import { IndexStateBadge } from "@/components/seo/index-state-badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { INDEX_STATE_LABELS, type IndexIssue } from "@/lib/indexing/diagnose";
import type { InspectionView } from "@/server/indexing/indexing.service";
import { inspectPageAction } from "../../actions";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const day = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

const ISSUE_TONES: Record<IndexIssue["severity"], string> = {
  fail: "border-destructive/30 bg-destructive/5",
  warn: "border-amber-500/30 bg-amber-500/5",
  info: "bg-muted/40",
};

export function IndexingCard({
  pageId,
  latest,
  issues,
  history,
  canInspect,
  canEdit,
  unavailableReason,
}: {
  pageId: string;
  latest: InspectionView | null;
  issues: IndexIssue[];
  history: InspectionView[];
  canInspect: boolean;
  canEdit: boolean;
  unavailableReason: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const inspect = () =>
    startTransition(async () => {
      const result = await inspectPageAction(pageId);
      if (!result.ok) toast.error(result.error.message);
      else toast.success(`Google: ${INDEX_STATE_LABELS[result.data.state as keyof typeof INDEX_STATE_LABELS] ?? result.data.state}`);
      router.refresh();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Indexing</CardTitle>
        <CardDescription>Whether Google has this page in its index, from Search Console&apos;s URL Inspection.</CardDescription>
        {canEdit && canInspect && (
          <CardAction>
            <Button size="sm" variant="ghost" disabled={pending} onClick={inspect}>
              <RefreshCwIcon data-icon="inline-start" className={pending ? "animate-spin" : undefined} aria-hidden />
              Check now
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {latest ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <IndexStateBadge state={latest.state} />
              <span className="text-xs text-muted-foreground">Checked {dateFormat.format(new Date(latest.createdAt))}</span>
            </div>
            <dl className="grid gap-2 text-xs">
              {latest.coverageState && <Fact label="Google says" value={latest.coverageState} />}
              <Fact label="Last crawled" value={latest.lastCrawlTime ? day.format(new Date(latest.lastCrawlTime)) : "Not crawled yet"} />
              {latest.googleCanonical && <Fact label="Google's canonical" value={latest.googleCanonical} mono />}
              {latest.sitemaps.length > 0 && <Fact label="Sitemaps" value={latest.sitemaps.join(", ")} mono />}
            </dl>
            {issues.length > 0 && (
              <ul className="space-y-2">
                {issues.map((issue) => (
                  <li key={issue.code} className={`rounded-lg border px-3 py-2 ${ISSUE_TONES[issue.severity]}`}>
                    <p>{issue.message}</p>
                    {issue.suggestion && <p className="mt-1 text-xs text-muted-foreground">{issue.suggestion}</p>}
                  </li>
                ))}
              </ul>
            )}
            {latest.inspectionLink && (
              <a href={latest.inspectionLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline">
                Open in Search Console
                <ExternalLinkIcon className="size-3" aria-hidden />
              </a>
            )}
            {history.length > 1 && (
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">History</summary>
                <ul className="mt-2 space-y-1 text-xs">
                  {history.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">{dateFormat.format(new Date(h.createdAt))}</span>
                      <IndexStateBadge state={h.state} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">
            {unavailableReason ?? "Not checked yet. Live pages are checked daily; use Check now to ask Google straight away."}
          </p>
        )}
        {latest && unavailableReason && <p className="text-xs text-muted-foreground">{unavailableReason}</p>}
      </CardContent>
    </Card>
  );
}

function Fact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono break-all" : undefined}>{value}</dd>
    </div>
  );
}
