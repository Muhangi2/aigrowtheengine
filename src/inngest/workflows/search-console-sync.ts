import "server-only";
import { toDate } from "@/lib/analytics/dates";
import { logger, serializeError } from "@/lib/logger";
import { enqueueSync, finishSync, planSync, syncChunk, websitesDueForSync } from "@/server/analytics/sync.service";
import { inngest } from "../client";
import { defineWorkflow } from "../define-workflow";
import { seoSyncRequested } from "../events";

/**
 * Imports Search Console data for one website, a week per step. Completed
 * weeks are never re-fetched on retry; re-running the whole sync upserts the
 * same rows (no duplicates). Expired or revoked Google access fails at once
 * and marks the connection for reconnecting; quota errors are retried later.
 */
export const searchConsoleSyncWorkflow = defineWorkflow({
  id: "search-console-sync",
  name: "Search Console sync",
  type: "PERFORMANCE_SYNC",
  event: seoSyncRequested,
  retries: 5,
  // One sync per organisation at a time keeps us well inside Google's per-user quotas.
  concurrencyPerOrganization: 1,
  timeout: "30m",
  run: async ({ data, step }) => {
    const { organizationId, websiteId } = data;
    const plan = await step.run("plan", () => planSync(organizationId, websiteId), { progress: 5 });

    let rows = 0;
    let requests = 0;
    for (const [i, chunk] of plan.chunks.entries()) {
      const result = await step.run(`sync-${chunk.start}`, () => syncChunk(organizationId, websiteId, plan.propertyUrl, chunk), {
        progress: 10 + Math.round((i / Math.max(1, plan.chunks.length)) * 80),
      });
      rows += result.rows;
      requests += result.requests;
    }

    await step.run("finish", () => finishSync(organizationId, websiteId, { dataThrough: plan.range?.end ?? null, rows }), { progress: 95 });
    return { range: plan.range, chunks: plan.chunks.length, rows, requests };
  },
});

/** Daily: queue a sync for every connected website. */
export const searchConsoleDailySync = inngest.createFunction(
  {
    id: "search-console-daily-sync",
    name: "Search Console daily sync",
    triggers: [{ cron: "0 6 * * *" }],
    retries: 2,
    concurrency: { limit: 1 },
  },
  async ({ step }) => {
    const sites = await step.run("find-websites", () => websitesDueForSync());
    const today = toDate(new Date());
    const results = await step.run("queue-syncs", async () => {
      let queued = 0;
      for (const site of sites) {
        try {
          await enqueueSync({ kind: "system", organizationId: site.organizationId, trigger: "SCHEDULE" }, site.organizationId, site.websiteId, { manual: false, dateKey: today });
          queued++;
        } catch (error) {
          // One website's problem (e.g. expired access) mustn't stop the others.
          logger.warn("Couldn't queue Search Console sync", { websiteId: site.websiteId, error: serializeError(error) });
        }
      }
      return { queued, total: sites.length };
    });
    return results;
  },
);
