import "server-only";
import { getDb } from "@/lib/db";
import { getAiProvider, getDefaultModel } from "@/server/ai/provider";
import { briefHash } from "@/server/content/brief";
import { generatePageContent } from "@/server/content/generate";
import { ensurePageForOpportunity, loadGenerationContext, markOpportunityInProgress } from "@/server/content/generation-context";
import type { StoredGeneration } from "@/server/content/stored-version";
import { createPageVersionForRun } from "@/server/pages/page-version.service";
import { evaluateVersionQuality } from "@/server/quality/quality.service";
import { markPageGenerated, markPageGenerating, markPageGenerationFailed } from "@/server/pages/page-lifecycle.service";
import { assertCanGenerate } from "@/server/billing/entitlements.service";
import { recordAiUsage, recordPageGenerated } from "@/server/usage/usage.service";
import { defineWorkflow } from "../define-workflow";
import { pageGenerationRequested } from "../events";

/**
 * Generates one page for an SEO opportunity and saves it as a new draft
 * PageVersion. Never publishes.
 *
 *   1. check usage limits
 *   2. load website profile, opportunity, template → build the content brief
 *   3. make sure the opportunity has a draft page
 *   4. generate with the AI provider and validate (one corrective retry)
 *   5. save the PageVersion (at most one per run) and record usage
 *
 * Retry safety: steps 1–3 are idempotent; step 4's result is saved by
 * Inngest once it succeeds, so a later failure never pays for generation
 * twice; step 5 can't create a duplicate version (unique per run).
 */
/** After a final failure: put the page (if one was created) into FAILED with the reason. */
export async function onPageGenerationFailed({
  data,
  error,
}: {
  data: { workflowRunId: string; organizationId: string };
  error: { message?: string };
}) {
  const run = await getDb().workflowRun.findFirst({
    where: { id: data.workflowRunId, organizationId: data.organizationId },
    select: { pageId: true },
  });
  if (run?.pageId) {
    await markPageGenerationFailed(data.organizationId, run.pageId, error.message || "Generation failed");
  }
}

export const pageGenerationWorkflow = defineWorkflow({
  id: "page-generation",
  name: "Page generation",
  type: "CONTENT_GENERATION",
  event: pageGenerationRequested,
  retries: 2,
  concurrencyPerOrganization: 3,
  timeout: "15m",
  onFailed: onPageGenerationFailed,
  run: async ({ data, step, attempt }) => {
    const { organizationId, workflowRunId, opportunityId } = data;

    await step.run("check-usage-limits", () => assertCanGenerate(organizationId).then(() => true), { progress: 5 });

    const context = await step.run("load-context", () => loadGenerationContext(organizationId, opportunityId), { progress: 10 });

    const pageId = await step.run(
      "prepare-page",
      async () => {
        await markOpportunityInProgress(organizationId, opportunityId);
        const id = await ensurePageForOpportunity(organizationId, context);
        await getDb().workflowRun.updateMany({ where: { id: workflowRunId, organizationId }, data: { pageId: id } });
        // Locks editing until the new version is saved; refuses if the page is being published.
        await markPageGenerating(organizationId, id, workflowRunId);
        return id;
      },
      { progress: 20 },
    );

    const generated = await step.run(
      "generate-content",
      async () => {
        // Checked again right before spending, in case other runs used the allowance meanwhile.
        await assertCanGenerate(organizationId);
        return generatePageContent({
          brief: context.brief,
          provider: getAiProvider(),
          model: getDefaultModel(),
          metadata: { workflow: "page-generation" },
          // Keyed by run, step attempt and call, so each billed call is recorded exactly once.
          onUsage: ({ index, model, usage }) =>
            recordAiUsage({
              organizationId,
              clientWorkspaceId: context.website.clientWorkspaceId,
              workflowRunId,
              model,
              usage,
              purpose: "page_generation",
              idempotencyKey: `${workflowRunId}:generate:attempt-${attempt + 1}:call-${index}`,
            }).then(() => undefined),
        });
      },
      { progress: 30 },
    );

    const saved = await step.run(
      "save-page-version",
      async () => {
        const outline: StoredGeneration = {
          kind: "generated-page",
          sections: generated.page.sections,
          faqs: generated.page.faqs,
          internalLinks: generated.page.internalLinks,
          structuredData: generated.page.structuredData,
          sources: generated.page.sources,
          missingInformation: generated.page.missingInformation,
          validation: generated.report,
          generation: {
            model: generated.model,
            promptVersion: generated.promptVersion,
            calls: generated.calls,
            usage: generated.usage,
            costUsd: generated.costUsd,
            briefHash: briefHash(context.brief),
            opportunityId,
          },
        };
        const { version, created } = await createPageVersionForRun({
          organizationId,
          pageId,
          workflowRunId,
          title: generated.page.seoTitle,
          content: generated.markdown,
          contentFormat: "MARKDOWN",
          metaTitle: generated.page.seoTitle,
          metaDescription: generated.page.metaDescription,
          slug: generated.page.slug,
          h1: generated.page.h1,
          // Plain JSON copy (Prisma's JSON input type doesn't accept our typed object directly).
          outline: JSON.parse(JSON.stringify(outline)),
          wordCount: generated.report.wordCount,
          source: "AI_GENERATED",
          changeSummary: `Generated from "${context.opportunity.title}" with ${generated.model}`,
        });
        await markPageGenerated(organizationId, pageId, { workflowRunId, versionId: version.id });
        await recordPageGenerated({
          organizationId,
          clientWorkspaceId: context.website.clientWorkspaceId,
          workflowRunId,
          pageId,
          idempotencyKey: `${workflowRunId}:page-generated`,
        });
        return { pageVersionId: version.id, versionNumber: version.versionNumber, created };
      },
      { progress: 90 },
    );

    // Deterministic quality report for the new version (shown to reviewers).
    const quality = await step.run(
      "quality-check",
      async () => {
        const report = await evaluateVersionQuality(organizationId, saved.pageVersionId);
        return { status: report.status, failed: report.summary.failed, warnings: report.summary.warnings };
      },
      { progress: 95 },
    );

    return {
      pageId,
      pageVersionId: saved.pageVersionId,
      quality,
      versionNumber: saved.versionNumber,
      warnings: generated.report.warnings.length,
      missingInformation: generated.page.missingInformation.length,
      model: generated.model,
      tokens: generated.usage.totalTokens,
      costUsd: generated.costUsd,
    };
  },
});
