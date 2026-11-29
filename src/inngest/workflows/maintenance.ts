import "server-only";
import { failStuckGeneratingPages, failStuckPublishingPages } from "@/server/pages/page-lifecycle.service";
import { failStuckRuns } from "@/server/workflows/workflow-run.service";
import { inngest } from "../client";

/**
 * Every 15 minutes, fails workflow runs that were never picked up or that
 * stopped reporting (a timeout cancels a run without calling its failure
 * handler). Keeps the status shown in the app honest.
 *
 * Also the template for scheduled work such as content refreshes: a cron
 * function finds what's due and enqueues one workflow run per item, rather
 * than doing the work itself.
 */
export const workflowMaintenance = inngest.createFunction(
  {
    id: "workflow-maintenance",
    name: "Workflow maintenance",
    triggers: [{ cron: "*/15 * * * *" }],
    retries: 2,
    // Never run two sweeps at once.
    concurrency: { limit: 1 },
  },
  async ({ step, logger }) => {
    const result = await step.run("fail-stuck-runs", () => failStuckRuns());
    if (result.queued || result.running) logger.warn(result, "Marked stuck workflow runs as failed");
    // Pages whose generation job has ended without updating them.
    const pages = await step.run("fail-stuck-pages", async () => (await failStuckGeneratingPages()) + (await failStuckPublishingPages()));
    if (pages) logger.warn({ pages }, "Marked pages stuck in generating as failed");
    return { ...result, pages };
  },
);
