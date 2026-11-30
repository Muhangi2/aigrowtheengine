import { eventType } from "inngest";
import { z } from "zod";

/**
 * Events that start workflows. Every workflow event carries the same
 * envelope: the WorkflowRun row tracking it and its organisation. Payloads
 * are validated when sent and when received.
 *
 * Keep payloads small and pass IDs. Workflows load fresh data from the
 * database inside steps.
 */
export const workflowEnvelope = z.object({
  workflowRunId: z.uuid(),
  organizationId: z.uuid(),
});
export type WorkflowEnvelope = z.infer<typeof workflowEnvelope>;

export const SYSTEM_TEST_MODES = ["succeed", "fail-once", "fail-always", "non-retriable"] as const;
export type SystemTestMode = (typeof SYSTEM_TEST_MODES)[number];

export const systemTestRequested = eventType("workflow/system-test.requested", {
  schema: workflowEnvelope.extend({
    mode: z.enum(SYSTEM_TEST_MODES),
    steps: z.number().int().min(1).max(10),
    delaySeconds: z.number().int().min(0).max(10),
  }),
});

// Future workflows. Their functions are added in later modules; the events
// are defined now so the payload contract is settled.

export const pageGenerationRequested = eventType("workflow/page-generation.requested", {
  schema: workflowEnvelope.extend({ opportunityId: z.uuid(), pageId: z.uuid().optional() }),
});

export const contentValidationRequested = eventType("workflow/content-validation.requested", {
  schema: workflowEnvelope.extend({ pageVersionId: z.uuid() }),
});

export const pagePublishRequested = eventType("workflow/page-publish.requested", {
  schema: workflowEnvelope.extend({
    pageId: z.uuid(),
    pageVersionId: z.uuid(),
    /** draft: create/update a WordPress draft (not public). publish: make it live. */
    mode: z.enum(["draft", "publish"]),
  }),
});

export const seoSyncRequested = eventType("workflow/seo-sync.requested", {
  schema: workflowEnvelope.extend({
    websiteId: z.uuid(),
    startDate: z.iso.date().optional(),
    endDate: z.iso.date().optional(),
  }),
});

export const contentRefreshRequested = eventType("workflow/content-refresh.requested", {
  schema: workflowEnvelope.extend({ pageId: z.uuid() }),
});

export const indexInspectionRequested = eventType("workflow/index-inspection.requested", {
  schema: workflowEnvelope.extend({ websiteId: z.uuid() }),
});
