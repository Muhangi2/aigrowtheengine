import "server-only";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { getDb } from "@/lib/db";
import { AppError, ConflictError } from "@/lib/errors";
import { pageGenerationRequested } from "@/inngest/events";
import { isAiConfigured } from "@/server/ai/provider";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { getOpportunity } from "@/server/opportunities/opportunity.service";
import { assertCanGenerate } from "@/server/billing/entitlements.service";
import { enqueueWorkflow, toWorkflowRunDto } from "@/server/workflows/workflow-run.service";
import { GENERATABLE_STATUSES } from "./generation-context";

/**
 * Requests generation of one page for an opportunity. Returns at once with
 * the workflow run; the work happens in the background.
 *
 * A second request while one is queued or running returns the same run.
 * Once it has finished, a new request regenerates (adding a new version).
 */
export async function requestPageGeneration(ctx: AuthContext, opportunityId: string) {
  authorize(ctx, "content:generate");
  await enforceRateLimit(ctx, "content.generate");
  const opportunity = await getOpportunity(ctx, opportunityId);

  if (!(GENERATABLE_STATUSES as readonly string[]).includes(opportunity.status)) {
    throw new ConflictError("Accept the opportunity before generating its page");
  }
  if (opportunity.pageId) {
    const page = await getDb().page.findFirst({ where: { id: opportunity.pageId, organizationId: ctx.organizationId }, select: { status: true } });
    if (page?.status === "PUBLISHING") throw new ConflictError("The page is being published. Try again when it finishes.");
  }
  const website = await getDb().website.findFirst({ where: { id: opportunity.website.id, organizationId: ctx.organizationId }, select: { status: true } });
  if (website?.status !== "ACTIVE") throw new ConflictError("This website is paused or archived. Make it active to generate content.");
  if (!isAiConfigured()) {
    throw new AppError("SERVICE_UNAVAILABLE", "AI generation isn't configured yet. Set OPENAI_API_KEY.");
  }
  await assertCanGenerate(ctx.organizationId);

  return enqueueWorkflow(
    { kind: "user", ctx },
    {
      type: "CONTENT_GENERATION",
      websiteId: opportunity.website.id,
      pageId: opportunity.pageId ?? undefined,
      input: { opportunityId: opportunity.id },
      idempotencyKey: `generate:${opportunity.id}`,
      reuseCompleted: false,
      event: (envelope) => pageGenerationRequested.create({ ...envelope, opportunityId: opportunity.id }),
    },
  );
}

/** The most recent generation run for an opportunity, for the UI. */
export async function getLatestGenerationRun(ctx: AuthContext, opportunityId: string) {
  authorize(ctx, "content:view");
  const run = await getDb().workflowRun.findFirst({
    where: {
      organizationId: ctx.organizationId,
      type: "CONTENT_GENERATION",
      input: { path: ["opportunityId"], equals: opportunityId },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      type: true,
      status: true,
      progress: true,
      currentStep: true,
      attempt: true,
      errorMessage: true,
      createdAt: true,
      startedAt: true,
      finishedAt: true,
      website: { select: { id: true, name: true } },
    },
  });
  return run ? toWorkflowRunDto(run) : null;
}
