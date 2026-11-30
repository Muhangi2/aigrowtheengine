"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RefreshCwIcon } from "@/components/icons";
import { IndexStateBadge } from "@/components/seo/index-state-badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkflowRunTracker } from "@/components/workflows/workflow-run-tracker";
import type { IndexState } from "@/generated/prisma/enums";
import { INDEX_STATE_LABELS } from "@/lib/indexing/diagnose";
import { checkIndexingAction } from "../../actions";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const ORDER: (IndexState | "UNCHECKED")[] = ["INDEXED", "INDEXED_WITH_ISSUES", "NOT_INDEXED", "BLOCKED", "UNKNOWN", "UNCHECKED"];

export function IndexingSummaryCard({
  websiteId,
  livePages,
  counts,
  problems,
  lastCheckedAt,
  activeRunId,
  canManage,
  available,
}: {
  websiteId: string;
  livePages: number;
  counts: Record<IndexState | "UNCHECKED", number>;
  problems: { id: string; title: string; url: string; state: IndexState; checkedAt: string | null }[];
  lastCheckedAt: string | null;
  activeRunId: string | null;
  canManage: boolean;
  /** Search Console is connected with a property selected. */
  available: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [runId, setRunId] = useState<string | null>(activeRunId);
  const indexed = counts.INDEXED + counts.INDEXED_WITH_ISSUES;

  const check = () =>
    startTransition(async () => {
      const result = await checkIndexingAction(websiteId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Index check started");
      setRunId(result.data.runId);
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Index coverage</CardTitle>
        <CardDescription>
          Which live pages Google has indexed, from Search Console&apos;s URL Inspection. Checked daily; pages that aren&apos;t indexed are
          re-checked every 2 days.
        </CardDescription>
        {canManage && available && livePages > 0 && (
          <CardAction>
            <Button size="sm" variant="outline" disabled={pending || runId !== null} onClick={check}>
              <RefreshCwIcon data-icon="inline-start" aria-hidden />
              Check now
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!available ? (
          <p className="text-muted-foreground">Connect Google Search Console and choose a property (above) to monitor indexing.</p>
        ) : livePages === 0 ? (
          <p className="text-muted-foreground">No live pages yet. Pages are checked once they&apos;re published.</p>
        ) : (
          <>
            <p>
              <span className="text-2xl font-semibold tabular-nums">{indexed}</span>
              <span className="text-muted-foreground"> of {livePages} live page{livePages === 1 ? "" : "s"} indexed</span>
              {lastCheckedAt && <span className="block text-xs text-muted-foreground">Last checked {dateFormat.format(new Date(lastCheckedAt))}</span>}
            </p>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {ORDER.filter((s) => counts[s] > 0).map((s) => (
                <li key={s}>
                  <span className="font-medium tabular-nums">{counts[s]}</span>{" "}
                  <span className="text-muted-foreground">{s === "UNCHECKED" ? "not checked yet" : INDEX_STATE_LABELS[s].toLowerCase()}</span>
                </li>
              ))}
            </ul>
            {problems.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Needs attention</p>
                <ul className="divide-y rounded-lg border">
                  {problems.slice(0, 10).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <Link href={`/dashboard/pages/${p.id}`} className="min-w-0 truncate font-medium underline-offset-4 hover:underline">
                        {p.title}
                      </Link>
                      <IndexStateBadge state={p.state} className="shrink-0" />
                    </li>
                  ))}
                </ul>
                {problems.length > 10 && <p className="text-xs text-muted-foreground">And {problems.length - 10} more.</p>}
              </div>
            )}
          </>
        )}
        {runId && (
          <WorkflowRunTracker
            runId={runId}
            onSettled={(r) => {
              if (r.status === "SUCCEEDED") toast.success("Index check finished");
              setRunId(null);
              router.refresh();
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}
