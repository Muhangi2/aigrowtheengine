import "server-only";
import { getDb } from "@/lib/db";
import { completePublish, ensurePublishRecord, failPublish, loadPublishContext, upsertWordPressPost } from "@/server/wordpress/publish.service";
import { defineWorkflow } from "../define-workflow";
import { pagePublishRequested } from "../events";

/**
 * Sends an approved page version to WordPress, as a draft or live.
 *
 *   1. load      check the page is still waiting to publish this approved
 *                version; build the post (no secrets in this result)
 *   2. record    one publish record per run (reused on retry)
 *   3. send      create or update the post (credentials decrypted inside the
 *                step, never returned); duplicate-safe, see publish.service
 *   4. complete  store post ID, URL and status; page → PUBLISHED / APPROVED
 *
 * Network errors, timeouts, 5xx and 429 are retried with backoff. Bad
 * credentials, missing capabilities, slug conflicts and validation errors
 * fail at once. After the last attempt the page moves to FAILED with the
 * reason, and the publish record is marked failed.
 */
export const pagePublishWorkflow = defineWorkflow({
  id: "page-publish",
  name: "WordPress publishing",
  type: "PAGE_PUBLISH",
  event: pagePublishRequested,
  retries: 4,
  // Be gentle with client WordPress sites.
  concurrencyPerOrganization: 2,
  timeout: "10m",
  onFailed: async ({ data, error }) => {
    await failPublish(data.organizationId, data.workflowRunId, data.pageId, error.message || "Publishing failed");
  },
  run: async ({ data, step }) => {
    const { organizationId, workflowRunId, pageId, pageVersionId, mode } = data;

    const context = await step.run("load", () => loadPublishContext(organizationId, pageId, pageVersionId), { progress: 10 });

    const record = await step.run(
      "record-attempt",
      async () => {
        const run = await getDb().workflowRun.findFirst({ where: { id: workflowRunId, organizationId }, select: { triggeredById: true } });
        return ensurePublishRecord(organizationId, workflowRunId, context, mode, run?.triggeredById ?? null);
      },
      { progress: 20 },
    );

    const result = await step.run("send-to-wordpress", () => upsertWordPressPost(organizationId, context, mode), { progress: 40 });

    await step.run("complete", () => completePublish(organizationId, { workflowRunId, recordId: record.id, context, mode, result }), { progress: 90 });

    return { postId: result.postId, url: result.link, status: result.status, action: record.action };
  },
});
