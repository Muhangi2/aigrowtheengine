import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { resetIdentity, signInAs } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { addKeyword } = await import("@/server/keywords/keyword.service");
const {
  changeOpportunityPriority,
  changeOpportunityStatus,
  createOpportunity,
  createServiceLocationOpportunities,
  getOpportunity,
  getWebsiteSeoSummary,
  listOpportunities,
  updateOpportunity,
} = await import("@/server/opportunities/opportunity.service");
const { createOpportunityAction, changeOpportunityStatusAction } = await import("@/app/(app)/dashboard/opportunities/actions");

const FORBIDDEN = { name: "ForbiddenError", status: 403 };
const NOT_FOUND = { name: "NotFoundError", status: 404 };
const CONFLICT = { name: "ConflictError", status: 409 };

const serviceLocation = (overrides: Record<string, unknown> = {}) => ({
  templateKey: "service-location",
  templateInputs: { service: "Plumbing", location: "Austin" },
  intent: "TRANSACTIONAL",
  ...overrides,
});

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("creating opportunities", () => {
  it("stores everything needed to describe the page", async () => {
    const { editor, website } = await setupSeoTenant();
    const kw1 = await addKeyword(editor.ctx, website.id, { term: "plumber austin", searchVolume: 900, difficulty: 30 });
    const kw2 = await addKeyword(editor.ctx, website.id, { term: "austin plumbing company", searchVolume: 100, difficulty: 40 });

    const created = await createOpportunity(
      editor.ctx,
      website.id,
      serviceLocation({
        summary: "Focus on 24/7 emergency response",
        targetAudience: "Austin homeowners with an urgent leak",
        informationNeeded: ["Response time", "Pricing"],
        keywordIds: [kw1.id, kw2.id],
        primaryKeywordId: kw2.id,
      }),
    );
    const o = await getOpportunity(editor.ctx, created.id);

    expect(o).toMatchObject({
      title: "Plumbing in Austin", // what it's about (auto title)
      templateKey: "service-location",
      templateVersion: 1,
      templateInputs: { service: "Plumbing", location: "Austin" },
      targetAudience: "Austin homeowners with an urgent leak", // who it's for
      intent: "TRANSACTIONAL", // which intent
      informationNeeded: ["Response time", "Pricing"], // what's needed
      status: "OPEN",
      priority: "MEDIUM",
    });
    expect(o.website.id).toBe(website.id); // which website
    expect(o.keywords.map((k) => [k.keyword.term, k.isPrimary])).toEqual([
      ["austin plumbing company", true],
      ["plumber austin", false],
    ]);
    expect(o.score).toBeGreaterThan(0);
    expect(await db.auditEvent.count({ where: { action: "opportunity.created" } })).toBe(1);
  });

  it("supports each page type with its own inputs", async () => {
    const { editor, website } = await setupSeoTenant();
    const useCase = await createOpportunity(editor.ctx, website.id, {
      templateKey: "use-case",
      templateInputs: { useCase: "slab leaks", solution: "Leak detection", persona: "Property managers" },
      intent: "COMMERCIAL",
    });
    const comparison = await createOpportunity(editor.ctx, website.id, {
      templateKey: "comparison",
      templateInputs: { subject: "Tankless water heaters", alternatives: ["Tank water heaters"], criteria: ["Cost"] },
      intent: "COMMERCIAL",
    });
    expect(useCase.title).toBe("Leak detection for Property managers: slab leaks");
    expect(comparison.title).toBe("Tankless water heaters vs Tank water heaters");
  });

  it("rejects the same page twice for a website, even phrased differently", async () => {
    const { editor, website } = await setupSeoTenant();
    await createOpportunity(editor.ctx, website.id, serviceLocation());
    await expect(
      createOpportunity(editor.ctx, website.id, serviceLocation({ templateInputs: { service: "plumbing", location: "AUSTIN" } })),
    ).rejects.toMatchObject(CONFLICT);
  });

  it("refuses keywords from another website, even in the same organization", async () => {
    const a = await setupSeoTenant("A");
    const ws2 = await db.website.create({
      data: { organizationId: a.org.id, clientWorkspaceId: a.workspace.id, name: "Other", baseUrl: "https://other.com", domain: "other.com" },
    });
    const foreign = await addKeyword(a.editor.ctx, ws2.id, { term: "plumber" });

    await expect(
      createOpportunity(a.editor.ctx, a.website.id, serviceLocation({ keywordIds: [foreign.id] })),
    ).rejects.toMatchObject({ name: "ValidationError" });
    expect(await db.seoOpportunity.count()).toBe(0);
  });

  it("refuses keywords from another organization", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    const keywordOfB = await addKeyword(b.editor.ctx, b.website.id, { term: "plumber" });
    await expect(
      createOpportunity(a.editor.ctx, a.website.id, serviceLocation({ keywordIds: [keywordOfB.id] })),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("can't be created on another organization's website", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    await expect(createOpportunity(a.owner.ctx, b.website.id, serviceLocation())).rejects.toMatchObject(NOT_FOUND);
  });

  it("is refused for viewers", async () => {
    const { viewer, website } = await setupSeoTenant();
    await expect(createOpportunity(viewer.ctx, website.id, serviceLocation())).rejects.toMatchObject(FORBIDDEN);
  });

  it("ignores a priority set by an editor, but honours an admin's", async () => {
    const { editor, admin, website } = await setupSeoTenant();
    const byEditor = await createOpportunity(editor.ctx, website.id, serviceLocation({ priority: "HIGH" }));
    const byAdmin = await createOpportunity(
      admin.ctx,
      website.id,
      serviceLocation({ priority: "HIGH", templateInputs: { service: "Drains", location: "Austin" } }),
    );
    expect(byEditor.priority).toBe("MEDIUM");
    expect(byAdmin.priority).toBe("HIGH");
  });
});

describe("the database itself", () => {
  it("rejects linking a keyword to an opportunity on a different website", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    const opportunity = await createOpportunity(a.editor.ctx, a.website.id, serviceLocation());
    const keywordOfB = await addKeyword(b.editor.ctx, b.website.id, { term: "x" });

    await expect(
      db.opportunityKeyword.create({
        data: { organizationId: a.org.id, websiteId: a.website.id, opportunityId: opportunity.id, keywordId: keywordOfB.id },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("editing opportunities", () => {
  it("replaces keywords, re-scores and keeps the editor's priority unchanged", async () => {
    const { editor, admin, website } = await setupSeoTenant();
    const kw = await addKeyword(editor.ctx, website.id, { term: "plumber austin", searchVolume: 10000, difficulty: 0 });
    const created = await createOpportunity(admin.ctx, website.id, serviceLocation({ priority: "LOW" }));
    expect(created.score).toBe(0);

    const updated = await updateOpportunity(editor.ctx, created.id, serviceLocation({ keywordIds: [kw.id], priority: "HIGH", title: "Custom title" }));
    expect(updated).toMatchObject({ score: 100, priority: "LOW", title: "Custom title" });
  });

  it("is blocked once completed", async () => {
    const { admin, website } = await setupSeoTenant();
    const o = await createOpportunity(admin.ctx, website.id, serviceLocation());
    for (const status of ["ACCEPTED", "IN_PROGRESS", "COMPLETED"]) await changeOpportunityStatus(admin.ctx, o.id, { status });
    await expect(updateOpportunity(admin.ctx, o.id, serviceLocation({ title: "x" }))).rejects.toMatchObject(CONFLICT);
  });

  it("can't touch another organization's opportunity", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    const ofB = await createOpportunity(b.editor.ctx, b.website.id, serviceLocation());
    await expect(getOpportunity(a.owner.ctx, ofB.id)).rejects.toMatchObject(NOT_FOUND);
    await expect(updateOpportunity(a.owner.ctx, ofB.id, serviceLocation({ title: "x" }))).rejects.toMatchObject(NOT_FOUND);
    await expect(changeOpportunityStatus(a.owner.ctx, ofB.id, { status: "DISMISSED" })).rejects.toMatchObject(NOT_FOUND);
    await expect(changeOpportunityPriority(a.owner.ctx, ofB.id, { priority: "HIGH" })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("status and priority", () => {
  it("moves through the workflow, stamping resolution time", async () => {
    const { admin, website } = await setupSeoTenant();
    const o = await createOpportunity(admin.ctx, website.id, serviceLocation());

    await changeOpportunityStatus(admin.ctx, o.id, { status: "ACCEPTED" });
    await changeOpportunityStatus(admin.ctx, o.id, { status: "IN_PROGRESS" });
    const done = await changeOpportunityStatus(admin.ctx, o.id, { status: "COMPLETED" });
    expect(done.status).toBe("COMPLETED");
    expect(done.resolvedAt).toBeInstanceOf(Date);

    const reopened = await changeOpportunityStatus(admin.ctx, o.id, { status: "IN_PROGRESS" });
    expect(reopened.resolvedAt).toBeNull();
    expect(await db.auditEvent.count({ where: { action: "opportunity.status_changed" } })).toBe(4);
  });

  it("rejects transitions that skip steps", async () => {
    const { admin, website } = await setupSeoTenant();
    const o = await createOpportunity(admin.ctx, website.id, serviceLocation());
    await expect(changeOpportunityStatus(admin.ctx, o.id, { status: "COMPLETED" })).rejects.toMatchObject(CONFLICT);
  });

  it("is limited to admins and owners", async () => {
    const { editor, owner, website } = await setupSeoTenant();
    const o = await createOpportunity(editor.ctx, website.id, serviceLocation());
    await expect(changeOpportunityStatus(editor.ctx, o.id, { status: "ACCEPTED" })).rejects.toMatchObject(FORBIDDEN);
    await expect(changeOpportunityPriority(editor.ctx, o.id, { priority: "HIGH" })).rejects.toMatchObject(FORBIDDEN);
    await expect(changeOpportunityPriority(owner.ctx, o.id, { priority: "HIGH" })).resolves.toMatchObject({ priority: "HIGH" });
  });

  it("is enforced through server actions too", async () => {
    const { editor, org, website } = await setupSeoTenant();
    const o = await createOpportunity(editor.ctx, website.id, serviceLocation());
    signInAs(editor.externalUserId, org.externalId);
    expect(await changeOpportunityStatusAction(o.id, "ACCEPTED")).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});

describe("listing opportunities", () => {
  it("sorts by priority, then score, and filters", async () => {
    const { admin, editor, website } = await setupSeoTenant();
    const big = await addKeyword(editor.ctx, website.id, { term: "big", searchVolume: 10000, difficulty: 0 });
    await createOpportunity(admin.ctx, website.id, serviceLocation({ priority: "LOW", templateInputs: { service: "A", location: "X" } }));
    await createOpportunity(admin.ctx, website.id, serviceLocation({ priority: "HIGH", templateInputs: { service: "B", location: "X" } }));
    await createOpportunity(
      admin.ctx,
      website.id,
      serviceLocation({ priority: "HIGH", keywordIds: [big.id], templateInputs: { service: "C", location: "X" } }),
    );

    const all = await listOpportunities(admin.ctx);
    expect(all.map((o) => o.title)).toEqual(["C in X", "B in X", "A in X"]);
    expect((await listOpportunities(admin.ctx, { priority: "LOW" })).map((o) => o.title)).toEqual(["A in X"]);
    expect(await listOpportunities(admin.ctx, { templateKey: "comparison" })).toEqual([]);
  });

  it("only shows the current organization's opportunities, ignoring bad filters", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    await createOpportunity(a.editor.ctx, a.website.id, serviceLocation());
    await createOpportunity(b.editor.ctx, b.website.id, serviceLocation());

    expect(await listOpportunities(a.viewer.ctx)).toHaveLength(1);
    // Filtering by another org's website returns nothing rather than leaking.
    expect(await listOpportunities(a.viewer.ctx, { websiteId: b.website.id })).toEqual([]);
    expect(await listOpportunities(a.viewer.ctx, { status: "BOGUS", websiteId: "junk" })).toHaveLength(1);
  });

  it("summarises keyword and opportunity counts for a website", async () => {
    const { admin, editor, website } = await setupSeoTenant();
    await addKeyword(editor.ctx, website.id, { term: "x" });
    const o = await createOpportunity(admin.ctx, website.id, serviceLocation());
    await createOpportunity(admin.ctx, website.id, serviceLocation({ templateInputs: { service: "Drains", location: "Austin" } }));
    await changeOpportunityStatus(admin.ctx, o.id, { status: "DISMISSED" });

    expect(await getWebsiteSeoSummary(admin.ctx, website.id)).toEqual({ keywords: 1, opportunities: 2, active: 1 });
  });
});

describe("service + location combinations", () => {
  it("creates one opportunity per pair with the website's audience and template checklist", async () => {
    const { editor, website } = await setupSeoTenant();
    const summary = await createServiceLocationOpportunities(editor.ctx, website.id, {
      services: ["Plumbing", "Drain cleaning"],
      locations: ["Austin", "Round Rock"],
    });
    expect(summary).toEqual({ created: 4, skipped: 0 });

    const titles = (await listOpportunities(editor.ctx)).map((o) => o.title).sort();
    expect(titles).toEqual([
      "Drain cleaning in Austin",
      "Drain cleaning in Round Rock",
      "Plumbing in Austin",
      "Plumbing in Round Rock",
    ]);
    const one = await db.seoOpportunity.findFirstOrThrow();
    expect(one.targetAudience).toBe("Homeowners");
    expect(one.informationNeeded.length).toBeGreaterThan(0);
  });

  it("skips pairs that already exist", async () => {
    const { editor, website } = await setupSeoTenant();
    await createOpportunity(editor.ctx, website.id, serviceLocation());
    const summary = await createServiceLocationOpportunities(editor.ctx, website.id, {
      services: ["plumbing", "Drains"],
      locations: ["austin"],
    });
    expect(summary).toEqual({ created: 1, skipped: 1 });
  });

  it("is refused for viewers and other organizations' websites", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    const input = { services: ["x"], locations: ["y"] };
    await expect(createServiceLocationOpportunities(a.viewer.ctx, a.website.id, input)).rejects.toMatchObject(FORBIDDEN);
    await expect(createServiceLocationOpportunities(a.owner.ctx, b.website.id, input)).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("server actions", () => {
  it("return nested field errors for template inputs", async () => {
    const { editor, org, website } = await setupSeoTenant();
    signInAs(editor.externalUserId, org.externalId);
    const result = await createOpportunityAction(website.id, serviceLocation({ templateInputs: { service: "" } }));
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    if (!result.ok) {
      expect(result.error.fieldErrors).toMatchObject({
        "templateInputs.service": "Service is required",
        "templateInputs.location": "Location is required",
      });
    }
  });
});
