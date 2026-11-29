"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/forms/native-select";
import { WorkflowRunTracker } from "@/components/workflows/workflow-run-tracker";
import { startSystemTestAction } from "../actions";

const modes = [
  { value: "succeed", label: "Succeed" },
  { value: "fail-once", label: "Fail once, then recover on retry" },
  { value: "fail-always", label: "Fail every attempt" },
  { value: "non-retriable", label: "Fail permanently (no retries)" },
];

export function SystemTestCard() {
  const router = useRouter();
  const [mode, setMode] = useState("succeed");
  const [runId, setRunId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function start() {
    startTransition(async () => {
      const result = await startSystemTestAction({ mode });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRunId(result.data.runId);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Test the job system</CardTitle>
        <CardDescription>
          Runs a short background job that does no real work, to check that jobs are queued, tracked, retried and
          recorded.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="test-mode" className="text-sm font-medium">
              Scenario
            </label>
            <NativeSelect id="test-mode" value={mode} onChange={(e) => setMode(e.target.value)} options={modes} disabled={pending} />
          </div>
          <Button onClick={start} disabled={pending}>
            {pending ? "Starting…" : "Run test job"}
          </Button>
        </div>
        {runId && <WorkflowRunTracker key={runId} runId={runId} />}
      </CardContent>
    </Card>
  );
}
