import { InngestTestEngine } from "@inngest/test";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { createFakeProvider, fakeGeneratedPage } from "../helpers/ai";
import { resetIdentity, signInAs } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";
import { subscribe } from "../helpers/billing";

const fake = createFakeProvider();
const aiState = { configured: true };

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/ai/provider", () => ({
  getAiProvider: () => fake.provider,
  isAiConfigured: () => aiState.configured,
  getDefaultModel: () => "gpt-5.5",
}));

const { inngest } = await import("@/inngest/client");
const { pageGenerationWorkflow, onPageGenerationFailed } = await import("@/inngest/workflows/page-generation");
const { AiProviderError } = await import("@/server/ai/errors");
const { resetServerEnvCache } = await import("@/lib/env");
const { addKeyword } = await import("@/server/keywords/keyword.service");
const { createOpportunity, changeOpportunityStatus } = await import("@/server/opportunities/opportunity.service");
const { requestPageGeneration } = await import("@/server/content/generation.service");
const { getPageWithVersion } = await import("@/server/pages/page.service");
const { getUsageSummary } = await import("@/server/usage/usage.service");
const { readStoredGeneration } = await import("@/server/content/stored-version");
const { requestPageGenerationAction } = await import("@/app/(app)/dashboard/opportunities/actions");

const send = vi.spyOn(inngest, "send");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
  fake.reset();
  aiState.configured = true;
  send.mockReset();
  send.mockResolvedValue({ ids: ["evt"] } as never);
});

afterEach(() => {
  resetServerEnvCache();
});

afterAll(async () => {
  await db.$disconnect();
});

/** A tenant with an accepted Service + Location opportunity and approved facts. */
async function setup(name = "Acme") {
  const tenant = await setupSeoTenant(name);
  await db.website.update({
    where: { id: tenant.website.id },
    data: { approvedFacts: ["Licensed in Texas (M-12345)"], brandVoice: "Friendly and direct" },
  });
  const keyword = await addKeyword(tenant.editor.ctx, tenant.website.id, { term: "emergency plumbing austin", searchVolume: 500 });
  const opportunity = await createOpportunity(tenant.admin.ctx, tenant.website.id, {
    templateKey: "service-location",
    templateInputs: { service: "Emergency plumbing", location: "Austin" },
    intent: "TRANSACTIONAL",
    keywordIds: [keyword.id],
  });
  await changeOpportunityStatus(tenant.admin.ctx, opportunity.id, { status: "ACCEPTED" });
  return { ...tenant, keyword, opportunity };
}

async function queueRun(t: Awaited<ReturnType<typeof setup>>) {
  const { run } = await requestPageGeneration(t.editor.ctx, t.opportunity.id);
  return run.id;
}

function engine(t: { org: { id: string }; opportunity: { id: string } }, workflowRunId: string, attempt?: number) {
  return new InngestTestEngine({
    function: pageGenerationWorkflow,
    events: [
      { name: "workflow/page-generation.requested", data: { workflowRunId, organizationId: t.org.id, opportunityId: t.opportunity.id } },
    ],
    transformCtx: attempt === undefined ? undefined : (ctx) => ({ ...ctx, attempt }),
  });
}

describe("page generation workflow", () => {
  it("generates one page from the opportunity and saves it as a draft version", async () => {
    const t = await setup();
    const runId = await queueRun(t);
    const { result, error } = await engine(t, runId).execute();
    expect(error).toBeUndefined();

    // A draft page linked to the opportunity, which is now in progress.
    const opportunity = await db.seoOpportunity.findUniqueOrThrow({ where: { id: t.opportunity.id } });
    expect(opportunity.status).toBe("IN_PROGRESS");
    const page = await db.page.findUniqueOrThrow({ where: { id: opportunity.pageId! } });
    expect(page).toMatchObject({ status: "DRAFT", templateKey: "service-location", pageType: "LOCATION_PAGE", keywordId: t.keyword.id });

    // The version carries every generated field.
    const version = await db.pageVersion.findFirstOrThrow({ where: { pageId: page.id } });
    expect(version).toMatchObject({
      versionNumber: 1,
      workflowRunId: runId,
      source: "AI_GENERATED",
      metaTitle: "Emergency Plumbing in Austin | Fast Local Plumbers",
      slug: "emergency-plumbing-austin",
      h1: "Emergency Plumbing in Austin",
      contentFormat: "MARKDOWN",
    });
    expect(page.currentVersionId).toBe(version.id);
    expect(version.metaDescription!.length).toBeGreaterThan(100);
    expect(version.content).toContain("# Emergency Plumbing in Austin");
    expect(version.content).toContain("## Frequently asked questions");
    expect(version.wordCount).toBeGreaterThan(700);

    const stored = readStoredGeneration(version.outline);
    expect(stored).not.toBeNull();
    expect(stored!.sections).toHaveLength(5);
    expect(stored!.faqs).toHaveLength(2);
    expect(stored!.internalLinks).toEqual([]); // the fake link isn't a known page of this site
    expect(stored!.structuredData[0]).toMatchObject({ type: "FAQPage", jsonLd: { "@type": "FAQPage" } });
    expect(stored!.missingInformation).toEqual(["Typical response time"]);
    expect(stored!.generation).toMatchObject({ model: "gpt-5.5", promptVersion: "page-generation@1", calls: 1, opportunityId: t.opportunity.id });

    // Not published.
    expect(await db.publishRecord.count()).toBe(0);
    expect(page.publishedVersionId).toBeNull();

    // The run succeeded and reports the result, including the quality report.
    expect(result).toMatchObject({ pageId: page.id, pageVersionId: version.id, versionNumber: 1, model: "gpt-5.5", tokens: 5500 });
    // The fake page still has an [ADD: …] placeholder, so the deterministic checks block it.
    expect((result as { quality: unknown }).quality).toMatchObject({ status: "blocked" });
    const checked = await db.pageVersion.findUniqueOrThrow({ where: { id: version.id } });
    expect(checked.qualityStatus).toBe("BLOCKED");
    expect((checked.qualityReport as { failed: { id: string }[] }).failed.map((c) => c.id)).toContain("business_information");
    expect(await db.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({ status: "SUCCEEDED", progress: 100, pageId: page.id });

    // The page went through GENERATING and back to DRAFT, recorded as system actions.
    const audit = await db.auditEvent.findMany({ where: { entityId: page.id }, orderBy: { createdAt: "asc" } });
    expect(audit.map((e) => [e.action, e.actorType])).toEqual([
      ["page.generation_started", "SYSTEM"],
      ["page.generated", "SYSTEM"],
    ]);
  });

  it("puts the page into FAILED, with the reason, when generation fails for good", async () => {
    const t = await setup();
    fake.respondWith(new AiProviderError("authentication", "The AI provider rejected our credentials"));
    const runId = await queueRun(t);
    await engine(t, runId).execute(); // fails non-retriably after the page was prepared
    const pageId = (await db.workflowRun.findUniqueOrThrow({ where: { id: runId } })).pageId!;
    expect((await db.page.findUniqueOrThrow({ where: { id: pageId } })).status).toBe("GENERATING");

    // What the workflow's failure handler runs after the final attempt:
    await onPageGenerationFailed({ data: { workflowRunId: runId, organizationId: t.org.id }, error: { message: "The AI provider rejected our credentials" } });
    expect(await db.page.findUniqueOrThrow({ where: { id: pageId } })).toMatchObject({
      status: "FAILED",
      statusMessage: "The AI provider rejected our credentials",
    });
  });

  it("refuses to generate while the page is being published", async () => {
    const t = await setup();
    await engine(t, await queueRun(t)).execute();
    const pageId = (await db.seoOpportunity.findUniqueOrThrow({ where: { id: t.opportunity.id } })).pageId!;
    await db.page.update({ where: { id: pageId }, data: { status: "PUBLISHING" } });
    await expect(requestPageGeneration(t.editor.ctx, t.opportunity.id)).rejects.toMatchObject({ name: "ConflictError" });
  });

  it("gives the AI a brief built from the website profile, opportunity and approved facts", async () => {
    const t = await setup();
    await engine(t, await queueRun(t)).execute();

    const request = fake.requests[0];
    const brief = JSON.parse(request.input.slice(request.input.indexOf("{")));
    expect(brief.business).toMatchObject({ websiteName: "Acme Site", approvedFacts: ["Licensed in Texas (M-12345)"], brandVoice: "Friendly and direct" });
    expect(brief.keywords.primary).toBe("emergency plumbing austin");
    expect(brief.page).toMatchObject({ templateKey: "service-location", inputs: { service: "Emergency plumbing", location: "Austin" } });
    expect(brief.intent.value).toBe("TRANSACTIONAL");
    expect(brief.audience).toBe("Homeowners");
    expect(request.schemaName).toBe("generated_page");
  });

  it("records token usage, estimated cost and the generated page", async () => {
    const t = await setup();
    const runId = await queueRun(t);
    await engine(t, runId).execute();

    const entries = await db.usageLedger.findMany({ where: { workflowRunId: runId }, orderBy: { meter: "asc" } });
    expect(entries.map((e) => [e.meter, e.quantity])).toEqual([
      ["AI_INPUT_TOKENS", 3000],
      ["AI_OUTPUT_TOKENS", 2500],
      ["PAGE_GENERATED", 1],
      ["AI_REQUEST", 1], // added to the enum later, so it sorts last

    ]);
    expect(entries.every((e) => e.clientWorkspaceId === t.workspace.id)).toBe(true);
    const { totals } = await getUsageSummary(t.org.id);
    expect(totals).toMatchObject({ pagesGenerated: 1, aiRequests: 1, inputTokens: 3000, outputTokens: 2500, tokens: 5500 });
    expect(totals.costUsd).toBeCloseTo(0.0855, 6);
  });

  it("is safe to retry: re-running the same run adds no version and no usage", async () => {
    const t = await setup();
    const runId = await queueRun(t);
    await engine(t, runId).execute();
    // Same run, same step attempt (e.g. a replay after the result was lost).
    await db.workflowRun.update({ where: { id: runId }, data: { status: "RUNNING" } });
    await engine(t, runId).execute();

    expect(await db.pageVersion.count()).toBe(1);
    expect(await db.usageLedger.count({ where: { meter: "PAGE_GENERATED" } })).toBe(1);
    expect(await db.page.count()).toBe(1);
  });

  it("adds a new version to the same page when regenerated", async () => {
    const t = await setup();
    await engine(t, await queueRun(t)).execute();
    await engine(t, await queueRun(t)).execute();

    const versions = await db.pageVersion.findMany({ orderBy: { versionNumber: "asc" } });
    expect(versions.map((v) => v.versionNumber)).toEqual([1, 2]);
    expect(new Set(versions.map((v) => v.pageId)).size).toBe(1);
  });

  it("asks again with feedback when the first output fails validation", async () => {
    const t = await setup();
    fake.respondWith(fakeGeneratedPage({ faqs: [] }), fakeGeneratedPage());
    const runId = await queueRun(t);
    const { error } = await engine(t, runId).execute();

    expect(error).toBeUndefined();
    expect(fake.requests).toHaveLength(2);
    expect(await db.usageLedger.count({ where: { workflowRunId: runId, meter: "AI_INPUT_TOKENS" } })).toBe(2);
  });

  it("fails permanently, without retries, when the output is still invalid", async () => {
    const t = await setup();
    fake.respondWith(fakeGeneratedPage({ h1: "" }), fakeGeneratedPage({ h1: "" }));
    const runId = await queueRun(t);
    const { error } = await engine(t, runId).execute();

    expect(error).toMatchObject({ name: "NonRetriableError", message: expect.stringContaining("failed validation") });
    expect(await db.pageVersion.count()).toBe(0);
    // Both billed calls are still recorded.
    expect(await db.usageLedger.count({ where: { workflowRunId: runId, meter: "AI_OUTPUT_TOKENS" } })).toBe(2);
  });

  it("retries transient AI errors and fails fast on permanent ones", async () => {
    const t = await setup();
    fake.respondWith(new AiProviderError("rate_limited", "slow down"));
    const transient = await engine(t, await queueRun(t)).execute();
    expect(transient.error).toMatchObject({ name: "AiProviderError", message: "slow down" });

    fake.reset();
    fake.respondWith(new AiProviderError("authentication", "bad key"));
    const t2 = await setup("Beta");
    const permanent = await engine(t2, await queueRun(t2)).execute();
    expect(permanent.error).toMatchObject({ name: "NonRetriableError", message: "bad key" });
  });

  it("stops before calling the AI when the plan's page limit is reached", async () => {
    const t = await setup();
    const runId = await queueRun(t);
    await subscribe(t.org.id, { maxPagesPerPeriod: 0 });

    const { error } = await engine(t, runId).execute();
    expect(error).toMatchObject({ name: "NonRetriableError", message: expect.stringContaining("limit is reached (0 generated pages)") });
    expect(fake.requests).toHaveLength(0);
  });

  it("refuses an opportunity that's no longer accepted", async () => {
    const t = await setup();
    const runId = await queueRun(t);
    await db.seoOpportunity.update({ where: { id: t.opportunity.id }, data: { status: "DISMISSED" } });
    const { error } = await engine(t, runId).execute();
    expect(error).toMatchObject({ name: "NonRetriableError" });
    expect(fake.requests).toHaveLength(0);
  });

  it("can't be pointed at another organization's opportunity", async () => {
    const a = await setup("Alpha");
    const b = await setup("Bravo");
    const runId = await queueRun(a);
    const { error } = await engine({ org: a.org, opportunity: b.opportunity }, runId).execute();
    expect(error).toMatchObject({ name: "NonRetriableError" });
    expect(await db.page.count()).toBe(0);
  });
});

describe("requesting generation", () => {
  it("queues a background run and returns at once", async () => {
    const t = await setup();
    signInAs(t.editor.externalUserId, t.org.externalId);
    const result = await requestPageGenerationAction(t.opportunity.id);

    expect(result).toMatchObject({ ok: true, data: { deduplicated: false } });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ name: "workflow/page-generation.requested", data: { opportunityId: t.opportunity.id } });
    expect(fake.requests).toHaveLength(0); // nothing generated inside the request
  });

  it("returns the same run while one is in progress, and a new one after it finishes", async () => {
    const t = await setup();
    const first = await requestPageGeneration(t.editor.ctx, t.opportunity.id);
    const again = await requestPageGeneration(t.editor.ctx, t.opportunity.id);
    expect(again).toMatchObject({ deduplicated: true, run: { id: first.run.id } });

    await db.workflowRun.update({ where: { id: first.run.id }, data: { status: "SUCCEEDED" } });
    const regenerate = await requestPageGeneration(t.editor.ctx, t.opportunity.id);
    expect(regenerate.deduplicated).toBe(false);
    expect(regenerate.run.id).not.toBe(first.run.id);
  });

  it("requires the generate permission", async () => {
    const t = await setup();
    await expect(requestPageGeneration(t.viewer.ctx, t.opportunity.id)).rejects.toMatchObject({ name: "ForbiddenError" });
    signInAs(t.viewer.externalUserId, t.org.externalId);
    expect(await requestPageGenerationAction(t.opportunity.id)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("requires an accepted opportunity", async () => {
    const t = await setup();
    await changeOpportunityStatus(t.admin.ctx, t.opportunity.id, { status: "OPEN" });
    await expect(requestPageGeneration(t.editor.ctx, t.opportunity.id)).rejects.toMatchObject({ name: "ConflictError" });
  });

  it("refuses for a paused or archived website (they don't count toward the plan)", async () => {
    const t = await setup();
    await db.website.update({ where: { id: t.website.id }, data: { status: "PAUSED" } });
    await expect(requestPageGeneration(t.editor.ctx, t.opportunity.id)).rejects.toMatchObject({ name: "ConflictError", message: expect.stringContaining("paused or archived") });
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses when the trial has ended", async () => {
    const t = await setup();
    await subscribe(t.org.id, { status: "TRIALING", trialEndsAt: new Date(Date.now() - 1000) });
    await expect(requestPageGeneration(t.editor.ctx, t.opportunity.id)).rejects.toMatchObject({ code: "PAYMENT_REQUIRED", status: 402 });
  });

  it("reports when AI isn't configured", async () => {
    const t = await setup();
    aiState.configured = false;
    await expect(requestPageGeneration(t.editor.ctx, t.opportunity.id)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses when the plan's AI cost limit is reached", async () => {
    const t = await setup();
    await subscribe(t.org.id, { maxAiCostPerPeriodUsd: 0.05 });
    await db.usageLedger.create({
      data: { organizationId: t.org.id, meter: "AI_OUTPUT_TOKENS", quantity: 10, costUsd: 0.06, idempotencyKey: "prior" },
    });
    await expect(requestPageGeneration(t.editor.ctx, t.opportunity.id)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED", status: 429 });
  });

  it("can't target another organization's opportunity", async () => {
    const a = await setup("Alpha");
    const b = await setup("Bravo");
    await expect(requestPageGeneration(a.owner.ctx, b.opportunity.id)).rejects.toMatchObject({ name: "NotFoundError" });
  });
});

describe("reading generated pages", () => {
  it("returns the latest version by default and older ones on request, within the organization", async () => {
    const a = await setup("Alpha");
    const b = await setup("Bravo");
    await engine(a, await queueRun(a)).execute();
    await engine(a, await queueRun(a)).execute();
    const pageId = (await db.seoOpportunity.findUniqueOrThrow({ where: { id: a.opportunity.id } })).pageId!;

    const latest = await getPageWithVersion(a.viewer.ctx, pageId);
    expect(latest.version?.versionNumber).toBe(2);
    expect(latest.page.versions.map((v) => v.versionNumber)).toEqual([2, 1]);
    expect((await getPageWithVersion(a.viewer.ctx, pageId, 1)).version?.versionNumber).toBe(1);
    await expect(getPageWithVersion(a.viewer.ctx, pageId, 9)).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(getPageWithVersion(b.owner.ctx, pageId)).rejects.toMatchObject({ name: "NotFoundError" });
  });
});
