"use client";

import { useEffect, useRef } from "react";
import { useWorkflowRun } from "@/hooks/use-workflow-run";
import { WORKFLOW_TYPE_LABELS, isTerminalStatus, type WorkflowRunDto } from "@/lib/workflows/labels";
import { ProgressBar, WorkflowStatusBadge, formatDuration } from "./workflow-status";

/** Live status of one background job. Reusable wherever a job is started. */
export function WorkflowRunTracker({ runId, onSettled }: { runId: string; onSettled?: (run: WorkflowRunDto) => void }) {
  const { run, error } = useWorkflowRun(runId);
  const settled = useRef(false);

  useEffect(() => {
    if (run && isTerminalStatus(run.status) && !settled.current) {
      settled.current = true;
      onSettled?.(run);
    }
  }, [run, onSettled]);

  if (!run) {
    return <p className="text-sm text-muted-foreground" aria-live="polite">{error ?? "Starting…"}</p>;
  }

  return (
    <div className="space-y-2 rounded-lg border p-3" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{WORKFLOW_TYPE_LABELS[run.type]}</span>
        <WorkflowStatusBadge status={run.status} />
      </div>
      <ProgressBar value={run.progress} label={`${WORKFLOW_TYPE_LABELS[run.type]} progress`} />
      <p className="text-xs text-muted-foreground">
        {run.status === "RUNNING" && run.currentStep && <>Current step: {run.currentStep}. </>}
        {run.attempt > 1 && <>Attempt {run.attempt}. </>}
        {run.durationMs !== null && <>Took {formatDuration(run.durationMs)}.</>}
      </p>
      {run.errorMessage && <p className="text-sm text-destructive">{run.errorMessage}</p>}
      {error && <p className="text-xs text-muted-foreground">{error}</p>}
    </div>
  );
}
