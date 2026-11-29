"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLinkIcon, FileUpIcon, GlobeIcon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkflowRunTracker } from "@/components/workflows/workflow-run-tracker";
import { isTerminalStatus, type WorkflowRunDto } from "@/lib/workflows/labels";
import { cn } from "@/lib/utils";
import { publishPageAction } from "../../actions";

type PublishRecordView = {
  id: string;
  action: "SYNC_DRAFT" | "PUBLISH" | "UPDATE" | "UNPUBLISH";
  status: "PENDING" | "SUCCEEDED" | "FAILED";
  externalUrl: string | null;
  errorMessage: string | null;
  createdAt: string;
  versionNumber: number;
  by: string | null;
};

const ACTION_LABELS = { SYNC_DRAFT: "Sent as draft", PUBLISH: "Published", UPDATE: "Updated", UNPUBLISH: "Unpublished" } as const;
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export function PublishingCard({
  pageId,
  websiteId,
  versionId,
  connection,
  isLive,
  publishedUrl,
  editUrl,
  canPublish,
  blockedReason,
  latestRun,
  records,
}: {
  pageId: string;
  websiteId: string;
  versionId: string | null;
  connection: { status: string; siteUrl: string | null } | null;
  isLive: boolean;
  publishedUrl: string | null;
  editUrl: string | null;
  canPublish: boolean;
  /** Why publishing isn't possible right now, if it isn't. */
  blockedReason: string | null;
  latestRun: WorkflowRunDto | null;
  records: PublishRecordView[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [runId, setRunId] = useState<string | null>(latestRun && !isTerminalStatus(latestRun.status) ? latestRun.id : null);

  function start(mode: "draft" | "publish") {
    if (!versionId) return;
    if (mode === "publish" && !window.confirm(isLive ? "Publish this version, replacing the live page on WordPress?" : "Publish this page to the live WordPress site?")) return;
    startTransition(async () => {
      const result = await publishPageAction(pageId, { versionId, mode });
      if (!result.ok) {
        toast.error(result.error.message);
        router.refresh();
        return;
      }
      setRunId(result.data.runId);
      router.refresh();
    });
  }

  const busy = pending || runId !== null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GlobeIcon className="size-4" aria-hidden />
          WordPress
        </CardTitle>
        <CardDescription>
          {!connection
            ? "This website isn't connected to WordPress."
            : isLive
              ? "Live on WordPress."
              : editUrl
                ? "On WordPress as a draft."
                : "Not on WordPress yet."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!connection ? (
          <Button variant="outline" render={<Link href={`/dashboard/websites/${websiteId}`} />} nativeButton={false}>
            Connect WordPress
          </Button>
        ) : (
          <>
            {(publishedUrl || editUrl) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {publishedUrl && isLive && (
                  <a href={publishedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline">
                    View live page <ExternalLinkIcon className="size-3.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
                {editUrl && (
                  <a href={editUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
                    Edit in WordPress <ExternalLinkIcon className="size-3.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </div>
            )}

            {canPublish && (
              <div className="flex flex-wrap gap-2">
                {!isLive && (
                  <Button variant="outline" disabled={busy || blockedReason !== null} onClick={() => start("draft")}>
                    <FileUpIcon data-icon="inline-start" aria-hidden />
                    Send as draft
                  </Button>
                )}
                <Button disabled={busy || blockedReason !== null} onClick={() => start("publish")}>
                  <GlobeIcon data-icon="inline-start" aria-hidden />
                  {isLive ? "Publish update" : "Publish"}
                </Button>
              </div>
            )}
            {blockedReason && <p className="text-muted-foreground">{blockedReason}</p>}

            {runId && (
              <WorkflowRunTracker
                key={runId}
                runId={runId}
                onSettled={(run) => {
                  if (run.status === "SUCCEEDED") toast.success("Sent to WordPress");
                  else toast.error(run.errorMessage ?? "Publishing failed");
                  setRunId(null);
                  router.refresh();
                }}
              />
            )}
          </>
        )}

        {records.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">History</p>
            <ul className="space-y-2">
              {records.map((r) => (
                <li key={r.id} className="space-y-0.5">
                  <p className="flex flex-wrap items-center gap-x-2">
                    <span className={cn("font-medium", r.status === "FAILED" && "text-destructive", r.status === "PENDING" && "text-muted-foreground")}>
                      {r.status === "FAILED" ? "Failed" : r.status === "PENDING" ? "In progress" : ACTION_LABELS[r.action]}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      v{r.versionNumber} · {dateFormat.format(new Date(r.createdAt))}
                      {r.by ? ` · ${r.by}` : ""}
                    </span>
                  </p>
                  {r.errorMessage && <p className="text-xs text-destructive">{r.errorMessage}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
