import "server-only";
import { toDate } from "@/lib/analytics/dates";
import { logger, serializeError } from "@/lib/logger";
import { enqueueIndexCheck, inspectBatch, planIndexCheck, websitesDueForIndexCheck } from "@/server/indexing/indexing.service";
import { inngest } from "../client";
import { defineWorkflow } from "../define-workflow";
import { indexInspectionRequested } from "../events";

/**
 * Checks a website's live pages with Search Console URL Inspection, in
 * batches. A retried batch skips pages this run already inspected. Expired
 * Google access fails at once (and marks the connection); quota errors are
 * retried later with backoff.
 */
export const indexInspectionWorkflow = defineWorkflow({
  id: "index-inspection",
  name: "Index check",
  type: "INDEX_INSPECTION",
  event: indexInspectionRequested,
  retries: 5,
  // One check per organisation at a time keeps us inside Google's per-minute limits.
  concurrencyPerOrganization: 1,
  timeout: "30m",
  run: async ({ data, step }) => {
    const { organizationId, websiteId, workflowRunId } = data;
    const plan = await step.run("plan", () => planIndexCheck(organizationId, websiteId), { progress: 5 });

    let inspected = 0;
    const counts: Record<string, number> = {};
    for (const [i, batch] of plan.batches.entries()) {
      const result = await step.run(`inspect-${i + 1}`, () => inspectBatch(organizationId, websiteId, workflowRunId, batch), {
        progress: 10 + Math.round((i / Math.max(1, plan.batches.length)) * 85),
      });
      inspected += result.inspected;
      for (const [state, n] of Object.entries(result.counts)) counts[state] = (counts[state] ?? 0) + (n ?? 0);
    }
    return { pages: plan.batches.flat().length, inspected, counts, skipped: plan.skipped };
  },
});

/** Daily: queue an index check for every website connected to Search Console. */
export const indexInspectionDaily = inngest.createFunction(
  {
    id: "index-inspection-daily",
    name: "Index check (daily)",
    // After the performance sync (06:00), so the two don't compete for quota.
    triggers: [{ cron: "0 7 * * *" }],
    retries: 2,
    concurrency: { limit: 1 },
  },
  async ({ step }) => {
    const sites = await step.run("find-websites", () => websitesDueForIndexCheck());
    const today = toDate(new Date());
    return step.run("queue-checks", async () => {
      let queued = 0;
      for (const site of sites) {
        try {
          await enqueueIndexCheck({ kind: "system", organizationId: site.organizationId, trigger: "SCHEDULE" }, site.organizationId, site.websiteId, { dateKey: today });
          queued++;
        } catch (error) {
          // One website's problem (e.g. expired access) mustn't stop the others.
          logger.warn("Couldn't queue index check", { websiteId: site.websiteId, error: serializeError(error) });
        }
      }
      return { queued, total: sites.length };
    });
  },
);
