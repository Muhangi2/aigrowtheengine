import type { Metadata } from "next";
import { ActivityIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { LiveRefresh } from "@/components/shared/live-refresh";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressBar, WorkflowStatusBadge, formatDuration } from "@/components/workflows/workflow-status";
import { getNavItem } from "@/config/navigation";
import { WORKFLOW_TYPE_LABELS } from "@/lib/workflows/labels";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { hasActiveRuns, listWorkflowRuns } from "@/server/workflows/workflow-run.service";
import { SystemTestCard } from "./_components/system-test-card";

const nav = getNavItem("/dashboard/activity");

export const metadata: Metadata = { title: nav.title };

const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export default async function ActivityPage() {
  const ctx = await requirePageAuth();
  const runs = await listWorkflowRuns(ctx, { limit: 50 });

  return (
    <div className="space-y-6">
      <PageHeader title={nav.title} description={nav.description} />
      <LiveRefresh active={hasActiveRuns(runs)} />

      {can(ctx, "content:approve") && <SystemTestCard />}

      {runs.length === 0 ? (
        <EmptyState
          icon={ActivityIcon}
          title="No background jobs yet"
          description="Jobs such as page generation and publishing will appear here as they run."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <caption className="sr-only">Recent background jobs, newest first</caption>
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Job</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="hidden w-40 px-3 py-2 font-medium md:table-cell">Progress</th>
                <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">Started</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {runs.map((run) => (
                <tr key={run.id} className="align-top">
                  <td className="px-3 py-2">
                    <span className="block font-medium">{WORKFLOW_TYPE_LABELS[run.type]}</span>
                    <span className="block text-xs text-muted-foreground">
                      {run.website?.name}
                      {run.status === "RUNNING" && run.currentStep && ` ${run.website ? "· " : ""}${run.currentStep}`}
                      {run.attempt > 1 && ` · attempt ${run.attempt}`}
                    </span>
                    {run.errorMessage && <span className="mt-1 block text-xs text-destructive">{run.errorMessage}</span>}
                  </td>
                  <td className="px-3 py-2"><WorkflowStatusBadge status={run.status} /></td>
                  <td className="hidden px-3 py-3 md:table-cell">
                    <ProgressBar value={run.progress} label={`${WORKFLOW_TYPE_LABELS[run.type]} progress`} />
                  </td>
                  <td className="hidden px-3 py-2 whitespace-nowrap text-muted-foreground sm:table-cell">
                    {run.startedAt ? timeFormat.format(new Date(run.startedAt)) : "Waiting…"}
                  </td>
                  <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{formatDuration(run.durationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
