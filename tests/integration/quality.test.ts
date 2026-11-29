import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildFaqJsonLd, documentToMarkdown, type PageDocument } from "@/lib/pages/document";
import { db, resetDatabase } from "../helpers/db";
import { resetIdentity } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const quality = await import("@/server/quality/quality.service");
const editor = await import("@/server/pages/page-editor.service");
const lifecycle = await import("@/server/pages/page-lifecycle.service");
const { publishBlockers, assertPublishable } = await import("@/server/pages/publish-policy");
const { resetServerEnvCache } = await import("@/lib/env");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterEach(() => {
  delete process.env.REQUIRE_HUMAN_APPROVAL;
  resetServerEnvCache();
});

afterAll(async () => {
  await db.$disconnect();
});

/** Varied prose so each page is genuinely distinct unless copied. */
function prose(seed: number, n: number): string {
  const vocab = "leak pipe water heater drain valve pressure repair install inspect crew truck parts quote visit kitchen bathroom basement flood damage safety code permit tank boiler shower faucet toilet sewer camera trench replace fitting copper joint seal flow winter frozen burst weekend night booking arrival estimate tidy careful honest local family neighbor street district suburb county bridge river hill park market".split(" ");
  let x = seed;
  return Array.from({ length: n }, () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return vocab[x % vocab.length];
  }).join(" ") + ".";
}

function doc(city: string, seed: number, overrides: Partial<PageDocument> = {}): PageDocument {
  const faqs = [{ question: `Do you cover all of ${city}?`, answer: `Yes, Acme Site covers every part of ${city}.` }];
  return {
    seoTitle: `Emergency Plumbing in ${city} | Acme Site`,
    metaDescription: `Emergency plumbing in ${city} from Acme Site. Leaks, bursts and blockages fixed by local plumbers. See the areas we cover and how to book a visit.`,
    slug: `emergency-plumbing-${city.toLowerCase().replace(/\W+/g, "-")}`,
    h1: `Emergency Plumbing in ${city}`,
    sections: [1, 2, 3].map((i) => ({ heading: `Part ${i} for ${city}`, level: "h2" as const, body: `Acme Site helps homeowners in ${city}. ${prose(seed + i, 200)} We serve ${city} daily.` })),
    faqs,
    ...overrides,
  };
}

/** Creates a page whose current version holds `document`, and runs the checks. */
async function createPage(t: Awaited<ReturnType<typeof setupSeoTenant>>, document: PageDocument) {
  const page = await db.page.create({
    data: { organizationId: t.org.id, websiteId: t.website.id, title: document.h1, slug: document.slug, status: "DRAFT" },
  });
  const version = await db.pageVersion.create({
    data: {
      organizationId: t.org.id,
      pageId: page.id,
      versionNumber: 1,
      title: document.seoTitle,
      metaTitle: document.seoTitle,
      metaDescription: document.metaDescription,
      slug: document.slug,
      h1: document.h1,
      content: documentToMarkdown(document),
      source: "AI_GENERATED",
      outline: JSON.parse(JSON.stringify({
        kind: "generated-page",
        sections: document.sections,
        faqs: document.faqs,
        internalLinks: [],
        structuredData: [{ type: "FAQPage", jsonLd: buildFaqJsonLd(document.faqs) }],
        sources: [],
        missingInformation: [],
        validation: { errors: [], warnings: [], wordCount: 600, removed: { internalLinks: 0, sources: 0, structuredData: 0 } },
        generation: null,
      })),
    },
  });
  await db.page.update({ where: { id: page.id }, data: { currentVersionId: version.id } });
  return { page, version };
}

const failedIds = (r: { failed: { id: string }[] }) => r.failed.map((c) => c.id);

describe("quality reports", () => {
  it("stores a report on the version with passed, failed, warnings, suggestions and status", async () => {
    const t = await setupSeoTenant("Acme");
    const { version } = await createPage(t, doc("Austin", 1));
    const report = await quality.evaluateVersionQuality(t.org.id, version.id);

    expect(report).toMatchObject({ humanReviewRequired: true, checksVersion: 1 });
    expect(report.passed.length + report.warnings.length + report.failed.length).toBe(12);
    expect(Array.isArray(report.suggestions)).toBe(true);
    expect(report.status).not.toBe("blocked");

    const stored = await db.pageVersion.findUniqueOrThrow({ where: { id: version.id } });
    expect(stored.qualityStatus).toBe(report.status === "ready_for_review" ? "READY_FOR_REVIEW" : "NEEDS_ATTENTION");
    expect(stored.qualityCheckedAt).toBeInstanceOf(Date);
    expect(quality.readQualityReport(stored.qualityReport)?.status).toBe(report.status);
  });

  it("is created for every version saved in the editor", async () => {
    const t = await setupSeoTenant("Acme");
    const { page, version } = await createPage(t, doc("Austin", 1));
    const v2 = await editor.savePageVersion(t.editor.ctx, page.id, { baseVersionId: version.id, document: doc("Austin", 1, { h1: "Emergency Plumbing in Austin, TX" }) });
    expect((await db.pageVersion.findUniqueOrThrow({ where: { id: v2.id } })).qualityStatus).not.toBeNull();
  });

  it("detects a near-duplicate page on the same website", async () => {
    const t = await setupSeoTenant("Acme");
    await createPage(t, doc("Austin", 1));
    const copy = JSON.parse(JSON.stringify(doc("Austin", 1)).replace(/Austin/g, "Round Rock")) as PageDocument;
    const { version } = await createPage(t, copy);

    const report = await quality.evaluateVersionQuality(t.org.id, version.id);
    expect(report.status).toBe("blocked");
    expect(failedIds(report)).toContain("duplicate_content");
  });

  it("never compares against other websites or organizations", async () => {
    const a = await setupSeoTenant("Alpha");
    const b = await setupSeoTenant("Bravo");
    await createPage(b, doc("Austin", 1));
    const { version } = await createPage(a, doc("Austin", 1)); // identical content, different tenant

    const report = await quality.evaluateVersionQuality(a.org.id, version.id);
    expect(failedIds(report)).not.toContain("duplicate_content");
    expect(failedIds(report)).not.toContain("canonical_url");
  });

  it("flags two pages competing for the same URL", async () => {
    const t = await setupSeoTenant("Acme");
    await createPage(t, doc("Austin", 1));
    const { version } = await createPage(t, doc("Austin", 99, { seoTitle: "Burst Pipe Repair in Austin | Acme Site", h1: "Burst Pipe Repair in Austin" }));
    const report = await quality.evaluateVersionQuality(t.org.id, version.id);
    expect(failedIds(report)).toContain("canonical_url");
  });

  it("re-runs on demand, picking up changes elsewhere on the site", async () => {
    const t = await setupSeoTenant("Acme");
    const { page, version } = await createPage(t, doc("Austin", 1));
    expect((await quality.evaluateVersionQuality(t.org.id, version.id)).status).not.toBe("blocked");

    await createPage(t, JSON.parse(JSON.stringify(doc("Austin", 1)).replace(/Austin/g, "Pflugerville")));
    const rerun = await quality.rerunQualityChecks(t.viewer.ctx, page.id);
    expect(rerun.status).toBe("blocked");
    await expect(quality.rerunQualityChecks((await setupSeoTenant("Other")).owner.ctx, page.id)).rejects.toMatchObject({ name: "NotFoundError" });
  });

  it("flags claims that aren't in the approved facts, and accepts them once approved", async () => {
    const t = await setupSeoTenant("Acme");
    const withClaim = doc("Austin", 1, {
      sections: [...doc("Austin", 1).sections, { heading: "Why Acme", level: "h2", body: "Over 15 years of experience and 2,000 happy customers." }],
    });
    const { version } = await createPage(t, withClaim);
    const before = await quality.evaluateVersionQuality(t.org.id, version.id);
    expect(failedIds(before)).toContain("unsupported_claims");

    await db.website.update({ where: { id: t.website.id }, data: { approvedFacts: ["15 years of experience", "2,000 customers served"] } });
    const after = await quality.evaluateVersionQuality(t.org.id, version.id);
    expect(failedIds(after)).not.toContain("unsupported_claims");
  });
});

describe("approval gate", () => {
  it("refuses approval if the page became a duplicate after it was submitted", async () => {
    const t = await setupSeoTenant("Acme");
    const { page, version } = await createPage(t, doc("Austin", 1));
    await lifecycle.submitPageForApproval(t.editor.ctx, page.id, { versionId: version.id });

    await createPage(t, JSON.parse(JSON.stringify(doc("Austin", 1)).replace(/Austin/g, "Cedar Park")));
    await expect(lifecycle.approvePage(t.admin.ctx, page.id, { versionId: version.id })).rejects.toMatchObject({
      name: "ConflictError",
      message: expect.stringContaining("duplicate content"),
      details: { failed: expect.arrayContaining(["duplicate_content"]) },
    });
    expect((await db.page.findUniqueOrThrow({ where: { id: page.id } })).status).toBe("REVIEW_REQUIRED");
  });

  it("records the quality status and outstanding warnings the approval was made against", async () => {
    const t = await setupSeoTenant("Acme");
    const { page, version } = await createPage(t, doc("Austin", 1));
    await lifecycle.submitPageForApproval(t.editor.ctx, page.id, { versionId: version.id });
    await lifecycle.approvePage(t.admin.ctx, page.id, { versionId: version.id });

    const event = await db.auditEvent.findFirstOrThrow({ where: { action: "page.approved" } });
    expect(event.metadata).toMatchObject({ versionId: version.id, qualityStatus: expect.stringMatching(/ready_for_review|needs_attention/) });
  });

  it("checks state before running quality checks", async () => {
    const t = await setupSeoTenant("Acme");
    const { page, version } = await createPage(t, doc("Austin", 1));
    await expect(lifecycle.approvePage(t.admin.ctx, page.id, { versionId: version.id })).rejects.toMatchObject({
      message: "A page that is draft can't be approved",
    });
    expect((await db.pageVersion.findUniqueOrThrow({ where: { id: version.id } })).qualityCheckedAt).toBeNull();
  });
});

describe("publish policy", () => {
  const approved = (overrides: Partial<Parameters<typeof publishBlockers>[0]> = {}) => ({
    status: "APPROVED" as const,
    currentVersionId: "v2",
    approvedVersionId: "v2",
    currentVersion: { qualityStatus: "READY_FOR_REVIEW" as const },
    ...overrides,
  });

  it("allows an approved page whose current version is the approved one and passes checks", () => {
    expect(publishBlockers(approved(), true)).toEqual([]);
    expect(publishBlockers(approved({ currentVersion: { qualityStatus: "NEEDS_ATTENTION" } }), true)).toEqual([]);
  });

  it("requires human approval by default", () => {
    expect(publishBlockers(approved({ status: "DRAFT", approvedVersionId: null }))).toEqual(
      expect.arrayContaining(["The page hasn't been approved."]),
    );
    expect(() => assertPublishable(approved({ status: "REVIEW_REQUIRED" }))).toThrow(/hasn't been approved/);
  });

  it("refuses when edits were made after approval", () => {
    expect(publishBlockers(approved({ currentVersionId: "v3" }), true).join(" ")).toMatch(/isn't the approved one/);
  });

  it("never publishes a version that fails quality checks, even without required approval", () => {
    expect(publishBlockers(approved({ currentVersion: { qualityStatus: "BLOCKED" } }), false)).toEqual(["The current version fails quality checks."]);
    expect(publishBlockers(approved({ currentVersion: { qualityStatus: null } }), false)).toEqual(["The quality checks haven't run on the current version."]);
  });

  it("can lift only the approval rule through configuration", () => {
    process.env.REQUIRE_HUMAN_APPROVAL = "false";
    resetServerEnvCache();
    expect(publishBlockers(approved({ status: "DRAFT", approvedVersionId: null }))).toEqual([]);
    expect(publishBlockers(approved({ status: "PUBLISHING" }))).toEqual(["A background job is working on the page."]);
  });
});
