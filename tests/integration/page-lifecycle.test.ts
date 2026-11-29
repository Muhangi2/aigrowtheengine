import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageStatus } from "@/generated/prisma/enums";
import type { PageDocument } from "@/lib/pages/document";
import { db, resetDatabase } from "../helpers/db";
import { resetIdentity, signInAs } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";
import { words } from "../helpers/ai";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const editor = await import("@/server/pages/page-editor.service");
const lifecycle = await import("@/server/pages/page-lifecycle.service");
const { readStoredGeneration } = await import("@/server/content/stored-version");
const actions = await import("@/app/(app)/dashboard/pages/actions");

const CONFLICT = { name: "ConflictError", status: 409 };
const FORBIDDEN = { name: "ForbiddenError", status: 403 };
const NOT_FOUND = { name: "NotFoundError", status: 404 };

const baseDoc: PageDocument = {
  seoTitle: "Emergency Plumbing in Austin | Acme",
  metaDescription: "Need an emergency plumber in Austin? Acme is family-owned and licensed in Texas. Call now for fast help with leaks and bursts.",
  slug: "emergency-plumbing-austin",
  h1: "Emergency Plumbing in Austin",
  sections: [
    { heading: "Introduction", level: "h2", body: `We fix leaks fast across Austin. ${words(250, "plumbing")}` },
    { heading: "What we cover", level: "h2", body: words(250, "repairs") },
    { heading: "Pricing", level: "h2", body: "Call-out fee: [ADD: call-out fee]." },
  ],
  faqs: [{ question: "Do you work weekends?", answer: "Yes, every weekend." }],
};
const ready = (overrides: Partial<PageDocument> = {}): PageDocument => ({
  ...baseDoc,
  sections: [baseDoc.sections[0], baseDoc.sections[1], { heading: "Pricing", level: "h2", body: "Call-out fee: $89." }],
  ...overrides,
});

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

/** A tenant with a generated page at version 1 (containing one placeholder). */
async function setup(name = "Acme", status: PageStatus = "DRAFT") {
  const t = await setupSeoTenant(name);
  // The fee mentioned in the content is an approved fact, so the claims check passes.
  await db.website.update({ where: { id: t.website.id }, data: { approvedFacts: ["Call-out fee $89", "Licensed in Texas"], businessDescription: "Acme is a family-owned plumber." } });
  const page = await db.page.create({
    data: { organizationId: t.org.id, websiteId: t.website.id, title: "Emergency plumbing in Austin", slug: "emergency-plumbing-austin", status },
  });
  const v1 = await db.pageVersion.create({
    data: {
      organizationId: t.org.id,
      pageId: page.id,
      versionNumber: 1,
      title: baseDoc.seoTitle,
      metaTitle: baseDoc.seoTitle,
      metaDescription: baseDoc.metaDescription,
      slug: baseDoc.slug,
      h1: baseDoc.h1,
      content: "# Emergency Plumbing in Austin",
      source: "AI_GENERATED",
      outline: {
        kind: "generated-page",
        sections: baseDoc.sections,
        faqs: baseDoc.faqs,
        internalLinks: [{ anchorText: "drain cleaning", targetUrl: `${t.website.baseUrl}/drain-cleaning`, placement: "Intro" }],
        structuredData: [{ type: "Service", jsonLd: { "@context": "https://schema.org", "@type": "Service", name: "Emergency plumbing" } }],
        sources: [],
        missingInformation: ["Call-out fee"],
        validation: { errors: [], warnings: [], wordCount: 10, removed: { internalLinks: 0, sources: 0, structuredData: 0 } },
        generation: {
          model: "gpt-5.5",
          promptVersion: "page-generation@1",
          calls: 1,
          usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, reasoningTokens: 0, totalTokens: 2 },
          costUsd: 0.01,
          briefHash: "abc",
          opportunityId: "00000000-0000-0000-0000-000000000000",
        },
      },
    },
  });
  await db.page.update({ where: { id: page.id }, data: { currentVersionId: v1.id } });
  return { ...t, page, v1 };
}

const pageRow = (id: string) => db.page.findUniqueOrThrow({ where: { id } });

describe("editing", () => {
  it("saves edits as a new version and keeps the previous one unchanged", async () => {
    const t = await setup();
    const v2 = await editor.savePageVersion(t.editor.ctx, t.page.id, {
      baseVersionId: t.v1.id,
      document: ready({ seoTitle: "Emergency Plumber Austin | Acme Plumbing" }),
      changeSummary: "Added the call-out fee",
    });

    expect(v2).toMatchObject({ versionNumber: 2, source: "HUMAN_EDITED", createdById: t.editor.user.id, metaTitle: "Emergency Plumber Austin | Acme Plumbing", changeSummary: "Added the call-out fee" });
    expect(v2.content).toContain("Call-out fee: $89.");
    expect((await pageRow(t.page.id)).currentVersionId).toBe(v2.id);

    // The original version is untouched.
    const original = await db.pageVersion.findUniqueOrThrow({ where: { id: t.v1.id } });
    expect(original).toMatchObject({ versionNumber: 1, metaTitle: baseDoc.seoTitle, source: "AI_GENERATED" });
  });

  it("carries forward links and provenance, and rebuilds FAQ structured data from the edited FAQs", async () => {
    const t = await setup();
    const v2 = await editor.savePageVersion(t.editor.ctx, t.page.id, {
      baseVersionId: t.v1.id,
      document: ready({ faqs: [{ question: "Are you insured?", answer: "Yes." }] }),
    });
    const stored = readStoredGeneration(v2.outline)!;
    expect(stored.kind).toBe("page-document");
    expect(stored.internalLinks).toHaveLength(1);
    expect(stored.generation?.model).toBe("gpt-5.5");
    expect(stored.edit).toEqual({ baseVersionNumber: 1, editedById: t.editor.user.id });
    expect(stored.missingInformation).toEqual([]); // no placeholders left
    const faq = stored.structuredData.find((s) => s.type === "FAQPage")!;
    expect(faq.jsonLd).toMatchObject({ mainEntity: [{ name: "Are you insured?" }] });
    expect(stored.structuredData.map((s) => s.type).sort()).toEqual(["FAQPage", "Service"]);
  });

  it("refuses to overwrite a newer version", async () => {
    const t = await setup();
    await editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready() });

    // A second editor still has version 1 open.
    await expect(
      editor.savePageVersion(t.admin.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready({ h1: "Mine" }) }),
    ).rejects.toMatchObject({ ...CONFLICT, message: expect.stringContaining("newer version") });
    expect(await db.pageVersion.count({ where: { pageId: t.page.id } })).toBe(2);
  });

  it("lets only one of two simultaneous saves from the same version win", async () => {
    const t = await setup();
    const results = await Promise.allSettled([
      editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready({ h1: "Editor A" }) }),
      editor.savePageVersion(t.admin.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready({ h1: "Editor B" }) }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(await db.pageVersion.count({ where: { pageId: t.page.id } })).toBe(2);
  });

  it("rejects a save with no changes, and invalid content", async () => {
    const t = await setup();
    await expect(editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: baseDoc })).rejects.toMatchObject({
      message: "There are no changes to save",
    });
    await expect(
      editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: { ...baseDoc, slug: "Bad Slug" } }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it.each(["GENERATING", "PUBLISHING"] as const)("is blocked while the page is %s", async (status) => {
    const t = await setup("Acme", status);
    await expect(editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready() })).rejects.toMatchObject(CONFLICT);
  });

  it("returns reviewed, approved, published and failed pages to draft", async () => {
    for (const status of ["REVIEW_REQUIRED", "APPROVED", "PUBLISHED", "FAILED"] as const) {
      await resetDatabase();
      const t = await setup("Acme", status);
      await editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready() });
      expect((await pageRow(t.page.id)).status).toBe("DRAFT");
    }
  });

  it("is limited to editors and above, within the organization", async () => {
    const a = await setup("Alpha");
    const b = await setup("Bravo");
    await expect(editor.savePageVersion(a.viewer.ctx, a.page.id, { baseVersionId: a.v1.id, document: ready() })).rejects.toMatchObject(FORBIDDEN);
    await expect(editor.savePageVersion(a.owner.ctx, b.page.id, { baseVersionId: b.v1.id, document: ready() })).rejects.toMatchObject(NOT_FOUND);
    await expect(editor.getPageForEditing(a.owner.ctx, b.page.id)).rejects.toMatchObject(NOT_FOUND);
  });

  it("restores an old version by copying it into a new one", async () => {
    const t = await setup();
    const v2 = await editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready({ h1: "Changed" }) });
    const v3 = await editor.restorePageVersion(t.editor.ctx, t.page.id, { versionNumber: 1, baseVersionId: v2.id });

    expect(v3).toMatchObject({ versionNumber: 3, h1: baseDoc.h1, changeSummary: "Restored version 1" });
    expect(await db.pageVersion.count({ where: { pageId: t.page.id } })).toBe(3);
    await expect(editor.restorePageVersion(t.editor.ctx, t.page.id, { versionNumber: 3, baseVersionId: v3.id })).rejects.toMatchObject({
      message: "That's already the current version",
    });
    await expect(editor.restorePageVersion(t.editor.ctx, t.page.id, { versionNumber: 1, baseVersionId: v2.id })).rejects.toMatchObject(CONFLICT);
  });
});

describe("review and approval", () => {
  async function readyForReview() {
    const t = await setup();
    const v2 = await editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v1.id, document: ready() });
    return { ...t, v2 };
  }

  it("runs the full cycle: edit → submit → request changes → edit → submit → approve", async () => {
    const t = await readyForReview();

    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v2.id });
    expect((await pageRow(t.page.id)).status).toBe("REVIEW_REQUIRED");

    await lifecycle.requestPageChanges(t.admin.ctx, t.page.id, { versionId: t.v2.id, note: "Mention the weekend surcharge." });
    expect(await pageRow(t.page.id)).toMatchObject({ status: "DRAFT", reviewNote: "Mention the weekend surcharge." });

    const v3 = await editor.savePageVersion(t.editor.ctx, t.page.id, {
      baseVersionId: t.v2.id,
      document: ready({ faqs: [{ question: "Weekend surcharge?", answer: "None." }] }),
    });
    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: v3.id });
    expect((await pageRow(t.page.id)).reviewNote).toBeNull();

    await lifecycle.approvePage(t.admin.ctx, t.page.id, { versionId: v3.id });
    const page = await pageRow(t.page.id);
    expect(page).toMatchObject({ status: "APPROVED", approvedVersionId: v3.id, approvedById: t.admin.user.id });
    expect(page.approvedAt).toBeInstanceOf(Date);

    const actionsLogged = (await db.auditEvent.findMany({ where: { entityId: t.page.id }, orderBy: { createdAt: "asc" } })).map((e) => e.action);
    expect(actionsLogged).toEqual(["page.edited", "page.submitted", "page.changes_requested", "page.edited", "page.submitted", "page.approved"]);
  });

  it("keeps the approval on the approved version; editing afterwards needs approval again", async () => {
    const t = await readyForReview();
    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v2.id });
    await lifecycle.approvePage(t.admin.ctx, t.page.id, { versionId: t.v2.id });

    const v3 = await editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.v2.id, document: ready({ h1: "Tweaked" }) });
    const page = await pageRow(t.page.id);
    expect(page).toMatchObject({ status: "DRAFT", currentVersionId: v3.id, approvedVersionId: t.v2.id });
  });

  it("won't approve or submit a version that's no longer current", async () => {
    const t = await readyForReview();
    await expect(lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v1.id })).rejects.toMatchObject(CONFLICT);

    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v2.id });
    await expect(lifecycle.approvePage(t.admin.ctx, t.page.id, { versionId: t.v1.id })).rejects.toMatchObject({
      ...CONFLICT,
      message: expect.stringContaining("newer version"),
    });
    expect((await pageRow(t.page.id)).status).toBe("REVIEW_REQUIRED");
  });

  it("won't submit while quality checks fail (e.g. placeholders remain)", async () => {
    const t = await setup();
    await expect(lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v1.id })).rejects.toMatchObject({
      ...CONFLICT,
      message: expect.stringContaining("required business information"),
    });
    expect((await pageRow(t.page.id)).status).toBe("DRAFT");
    // The fresh report was saved on the version.
    expect((await db.pageVersion.findUniqueOrThrow({ where: { id: t.v1.id } })).qualityStatus).toBe("BLOCKED");
  });

  it("enforces state transitions", async () => {
    const t = await readyForReview();
    // Approving a draft that was never submitted.
    await expect(lifecycle.approvePage(t.admin.ctx, t.page.id, { versionId: t.v2.id })).rejects.toMatchObject({
      ...CONFLICT,
      message: "A page that is draft can't be approved",
    });
    await expect(lifecycle.requestPageChanges(t.admin.ctx, t.page.id, { versionId: t.v2.id, note: "x" })).rejects.toMatchObject(CONFLICT);
    // Submitting twice.
    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v2.id });
    await expect(lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v2.id })).rejects.toMatchObject(CONFLICT);
  });

  it("splits roles: editors submit, only admins and owners approve or request changes", async () => {
    const t = await readyForReview();
    await expect(lifecycle.submitPageForApproval(t.viewer.ctx, t.page.id, { versionId: t.v2.id })).rejects.toMatchObject(FORBIDDEN);
    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v2.id });
    await expect(lifecycle.approvePage(t.editor.ctx, t.page.id, { versionId: t.v2.id })).rejects.toMatchObject(FORBIDDEN);
    await expect(lifecycle.requestPageChanges(t.editor.ctx, t.page.id, { versionId: t.v2.id, note: "x" })).rejects.toMatchObject(FORBIDDEN);
    await expect(lifecycle.approvePage(t.owner.ctx, t.page.id, { versionId: t.v2.id })).resolves.toMatchObject({ status: "APPROVED" });
  });

  it("requires a note when requesting changes", async () => {
    const t = await readyForReview();
    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: t.v2.id });
    await expect(lifecycle.requestPageChanges(t.admin.ctx, t.page.id, { versionId: t.v2.id, note: " " })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("can't act on another organization's page", async () => {
    const a = await setup("Alpha");
    const b = await setup("Bravo");
    await expect(lifecycle.submitPageForApproval(a.owner.ctx, b.page.id, { versionId: b.v1.id })).rejects.toMatchObject(NOT_FOUND);
    await expect(lifecycle.approvePage(a.owner.ctx, b.page.id, { versionId: b.v1.id })).rejects.toMatchObject(NOT_FOUND);
  });

  it("is enforced through server actions", async () => {
    const t = await readyForReview();
    signInAs(t.editor.externalUserId, t.org.externalId);
    expect(await actions.submitPageAction(t.page.id, t.v2.id)).toMatchObject({ ok: true, data: { status: "REVIEW_REQUIRED" } });
    expect(await actions.approvePageAction(t.page.id, t.v2.id)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });

    signInAs(t.admin.externalUserId, t.org.externalId);
    expect(await actions.approvePageAction(t.page.id, t.v1.id)).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(await actions.approvePageAction(t.page.id, t.v2.id)).toMatchObject({ ok: true, data: { status: "APPROVED" } });
  });

  it("reports a stale save as a conflict through the action, so the editor can show it", async () => {
    const t = await setup();
    signInAs(t.editor.externalUserId, t.org.externalId);
    expect(await actions.savePageAction(t.page.id, { baseVersionId: t.v1.id, document: ready() })).toMatchObject({ ok: true, data: { versionNumber: 2 } });
    expect(await actions.savePageAction(t.page.id, { baseVersionId: t.v1.id, document: ready({ h1: "Late" }) })).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
  });
});

describe("generation states", () => {
  it("moves a page to GENERATING and back to DRAFT, refusing while publishing", async () => {
    const t = await setup();
    const runId = "00000000-0000-7000-8000-000000000001";
    await lifecycle.markPageGenerating(t.org.id, t.page.id, runId);
    expect((await pageRow(t.page.id)).status).toBe("GENERATING");
    await lifecycle.markPageGenerating(t.org.id, t.page.id, runId); // retry-safe

    await lifecycle.markPageGenerated(t.org.id, t.page.id, { workflowRunId: runId, versionId: t.v1.id });
    expect((await pageRow(t.page.id)).status).toBe("DRAFT");

    await db.page.update({ where: { id: t.page.id }, data: { status: "PUBLISHING" } });
    await expect(lifecycle.markPageGenerating(t.org.id, t.page.id, runId)).rejects.toMatchObject(CONFLICT);
  });

  it("records a generation failure with its reason", async () => {
    const t = await setup("Acme", "GENERATING");
    expect(await lifecycle.markPageGenerationFailed(t.org.id, t.page.id, "The AI provider rejected our credentials")).toBe(true);
    expect(await pageRow(t.page.id)).toMatchObject({ status: "FAILED", statusMessage: "The AI provider rejected our credentials" });
    // Only applies while generating.
    expect(await lifecycle.markPageGenerationFailed(t.org.id, t.page.id, "late")).toBe(false);
    expect(await db.auditEvent.count({ where: { action: "page.generation_failed" } })).toBe(1);
  });

  it("frees pages stuck in GENERATING once no generation job is active", async () => {
    const stuck = await setup("Stuck", "GENERATING");
    const busy = await setup("Busy", "GENERATING");
    await db.workflowRun.create({
      data: { organizationId: busy.org.id, type: "CONTENT_GENERATION", status: "RUNNING", pageId: busy.page.id, input: {} },
    });

    expect(await lifecycle.failStuckGeneratingPages()).toBe(1);
    expect((await pageRow(stuck.page.id)).status).toBe("FAILED");
    expect((await pageRow(busy.page.id)).status).toBe("GENERATING");
  });
});
