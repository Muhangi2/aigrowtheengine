"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileTextIcon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkflowRunTracker } from "@/components/workflows/workflow-run-tracker";
import { isTerminalStatus, type WorkflowRunDto } from "@/lib/workflows/labels";
import { requestPageGenerationAction } from "../../actions";

type Props = {
  opportunityId: string;
  pageId: string | null;
  latestRun: WorkflowRunDto | null;
  /** Why generation isn't available, if it isn't. */
  blockedReason: string | null;
};

export function GeneratePageCard({ opportunityId, pageId, latestRun, blockedReason }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Track the run we started, or one already in progress when the page loaded.
  const [runId, setRunId] = useState<string | null>(latestRun && !isTerminalStatus(latestRun.status) ? latestRun.id : null);

  function generate() {
    startTransition(async () => {
      const result = await requestPageGenerationAction(opportunityId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (result.data.deduplicated) toast.info("Generation is already in progress");
      setRunId(result.data.runId);
    });
  }

  const running = runId !== null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Page content</CardTitle>
        <CardDescription>
          {pageId
            ? "Generate a new draft version from this opportunity. Earlier versions are kept."
            : "Generate a first draft from this opportunity, the website profile and its approved facts. Nothing is published."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {pageId && (
            <Button variant="outline" render={<Link href={`/dashboard/pages/${pageId}`} />} nativeButton={false}>
              View page
            </Button>
          )}
          <Button onClick={generate} disabled={pending || running || blockedReason !== null}>
            <FileTextIcon data-icon="inline-start" aria-hidden />
            {pending ? "Starting…" : pageId ? "Generate new version" : "Generate page"}
          </Button>
        </div>
        {blockedReason && <p className="text-sm text-muted-foreground">{blockedReason}</p>}
        {runId && (
          <WorkflowRunTracker
            key={runId}
            runId={runId}
            onSettled={(run) => {
              if (run.status === "SUCCEEDED") toast.success("Page generated");
              setRunId(null);
              router.refresh();
            }}
          />
        )}
        {!runId && latestRun?.status === "FAILED" && (
          <p className="text-sm text-destructive">Last attempt failed: {latestRun.errorMessage}</p>
        )}
      </CardContent>
    </Card>
  );
}
