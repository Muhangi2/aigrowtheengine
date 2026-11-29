"use client";

import { useEffect, useState } from "react";
import { isTerminalStatus, type WorkflowRunDto } from "@/lib/workflows/labels";

/**
 * Polls a workflow run's status until it finishes. Backs off from 1.5s to
 * 10s, and pauses while the tab is hidden.
 */
export function useWorkflowRun(runId: string | null) {
  const [run, setRun] = useState<WorkflowRunDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 1500;

    async function poll() {
      if (document.hidden) {
        timer = setTimeout(poll, delay);
        return;
      }
      try {
        const response = await fetch(`/api/workflow-runs/${runId}`, { cache: "no-store" });
        const body = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setError(body?.error?.message ?? "Couldn't load the job status");
          return;
        }
        setError(null);
        setRun(body.data);
        if (isTerminalStatus(body.data.status)) return;
      } catch {
        if (cancelled) return;
        setError("Connection lost. Retrying…");
      }
      delay = Math.min(delay * 1.3, 10_000);
      timer = setTimeout(poll, delay);
    }

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [runId]);

  return { run, error };
}
