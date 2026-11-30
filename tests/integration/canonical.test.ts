import { InngestTestEngine } from "@inngest/test";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { FakeWordPress } from "../helpers/fake-wordpress";
import { resetIdentity } from "../helpers/identity";
import { createPageWithDocument, qualityDoc } from "../helpers/pages";
import { setupSeoTenant } from "../helpers/seo";

const wp = vi.hoisted(() => ({ current: null as unknown as FakeWordPress }));
vi.mock("@/server/wordpress/transport", () => ({ wordpressTransport: { fetch: (url: string, init: RequestInit) => wp.current.fetch(url, init) } }));
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.216.34" }] }));
vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { inngest } = await import("@/inngest/client");
const { pagePublishWorkflow } = await import("@/inngest/workflows/page-publish");
const canonical = await import("@/server/seo/canonical.service");
const connection = await import("@/server/wordpress/connection.service");
const publishing = await import("@/server/wordpress/publish.service");
const lifecycle = await import("@/server/pages/page-lifecycle.service");
const quality = await import("@/server/quality/quality.service");

const send = vi.spyOn(inngest, "send");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
  wp.current = new FakeWordPress();
  send.mockReset();
  send.mockResolvedValue({ ids: ["evt"] } as never);
});

afterAll(async () => {
  await db.$disconnect();
});

/** Two pages on one site: an original and a near-copy of it. */
async function setup() {
  const t = await setupSeoTenant("Acme");
  const original = await createPageWithDocument(t, qualityDoc("Austin", 1));
  const copyDoc = qualityDoc("Austin", 1, { slug: "austin-emergency-plumber", seoTitle: "Austin Emergency Plumber | Acme Site", metaDescription: "A different meta description for the copy of the Austin emergency plumbing page, long enough to pass the checks we run." });
  const copy = await createPageWithDocument(t, copyDoc);
  return { ...t, original, copy };
}

const originalUrl = "https://acme-site.com/emergency-plumbing-austin";
const copyUrl = "https://acme-site.com/austin-emergency-plumber";
const pageRow = (id: string) => db.page.findUniqueOrThrow({ where: { id } });

describe("setting a canonical URL", () => {
  it("saves an on-site override, accepts paths, and records it in the audit log", async () => {
    const t = await setup();
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: "/emergency-plumbing-austin#top" });
    expect((await pageRow(t.copy.page.id)).canonicalUrl).toBe(originalUrl);
    const audit = await db.auditEvent.findFirstOrThrow({ where: { action: "page.canonical_changed" } });
    expect(audit.metadata).toEqual({ from: null, to: originalUrl });
  });

  it("treats the page's own URL or an empty value as self-canonical", async () => {
    const t = await setup();
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: originalUrl });
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: `${copyUrl}/` });
    expect((await pageRow(t.copy.page.id)).canonicalUrl).toBeNull();
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: originalUrl });
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: null });
    expect((await pageRow(t.copy.page.id)).canonicalUrl).toBeNull();
  });

  it.each([
    ["https://competitor.com/page", /must be on acme-site.com/],
    ["https://acme-site.com/page?ref=1", /query string/],
    ["javascript:alert(1)", /must start with https/],
    ["not a url", /Enter a full URL/],
  ])("rejects %j", async (canonicalUrl, message) => {
    const t = await setup();
    await expect(canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl })).rejects.toMatchObject({ name: "ValidationError", message: expect.stringMatching(message) });
  });

  it("refuses canonical loops and chains between pages", async () => {
    const t = await setup();
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: originalUrl });
    await expect(canonical.setPageCanonical(t.editor.ctx, t.original.page.id, { canonicalUrl: copyUrl })).rejects.toMatchObject({
      name: "ConflictError",
      message: expect.stringContaining("already points its canonical at this page"),
    });

    const third = await createPageWithDocument(t, qualityDoc("Round Rock", 7));
    await expect(canonical.setPageCanonical(t.editor.ctx, third.page.id, { canonicalUrl: copyUrl })).rejects.toMatchObject({
      message: expect.stringContaining(`Point this page there directly`),
    });
  });

  it("needs edit permission and stays within the organization", async () => {
    const t = await setup();
    await expect(canonical.setPageCanonical(t.viewer.ctx, t.copy.page.id, { canonicalUrl: originalUrl })).rejects.toMatchObject({ name: "ForbiddenError" });
    const other = await setupSeoTenant("Bravo");
    await expect(canonical.setPageCanonical(other.admin.ctx, t.copy.page.id, { canonicalUrl: null })).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(canonical.getCanonicalOverview(other.admin.ctx, t.copy.page.id)).rejects.toMatchObject({ name: "NotFoundError" });
  });
});

describe("duplicates and quality checks", () => {
  it("lists near-duplicates in the overview", async () => {
    const t = await setup();
    const overview = await canonical.getCanonicalOverview(t.viewer.ctx, t.copy.page.id);
    expect(overview).toMatchObject({ selfUrl: copyUrl, isSelf: true, wordpressCanonicalField: null });
    expect(overview.duplicates).toEqual([expect.objectContaining({ pageId: t.original.page.id, url: originalUrl, isCanonicalTarget: false })]);
    expect(overview.duplicates[0].overlap).toBeGreaterThan(0.9);
  });

  it("stops failing the duplicate check once the copy points its canonical at the original", async () => {
    const t = await setup();
    const before = await quality.evaluateVersionQuality(t.org.id, t.copy.version.id);
    expect(before.failed.map((c) => c.id)).toContain("duplicate_content");

    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: originalUrl });
    const stored = await db.pageVersion.findUniqueOrThrow({ where: { id: t.copy.version.id } });
    const report = stored.qualityReport as { failed: { id: string }[]; passed: { id: string; message: string }[] };
    expect(report.failed.map((c) => c.id)).not.toContain("duplicate_content");
    expect(report.passed.find((c) => c.id === "canonical_url")?.message).toMatch(/Points to https:\/\/acme-site.com\/emergency-plumbing-austin/);

    // The original is consolidated too: the copy defers to it.
    const original = await quality.evaluateVersionQuality(t.org.id, t.original.version.id);
    expect(original.failed.map((c) => c.id)).not.toContain("duplicate_content");
  });
});

describe("publishing the canonical to WordPress", () => {
  async function approveAndConnect(t: Awaited<ReturnType<typeof setup>>, registeredMeta: string[]) {
    wp.current.registeredMeta = registeredMeta;
    wp.current.addForeignPost("pages", "about");
    await connection.connectWordPress(t.admin.ctx, t.website.id, {
      siteUrl: wp.current.base,
      username: "aige-editor",
      applicationPassword: "abcd EFGH 1234 ijkl MNOP 5678",
      postType: "pages",
    });
    await lifecycle.submitPageForApproval(t.editor.ctx, t.copy.page.id, { versionId: t.copy.version.id });
    await lifecycle.approvePage(t.admin.ctx, t.copy.page.id, { versionId: t.copy.version.id });
  }

  async function publish(t: Awaited<ReturnType<typeof setup>>) {
    const { run } = await publishing.requestPagePublish(t.admin.ctx, t.copy.page.id, { versionId: t.copy.version.id, mode: "publish" });
    const engine = new InngestTestEngine({
      function: pagePublishWorkflow,
      events: [{ name: "workflow/page-publish.requested", data: { workflowRunId: run.id, organizationId: t.org.id, pageId: t.copy.page.id, pageVersionId: t.copy.version.id, mode: "publish" } }],
    });
    const { error } = await engine.execute();
    expect(error).toBeUndefined();
    const page = await pageRow(t.copy.page.id);
    return [...wp.current.posts.values()].find((p) => String(p.id) === page.externalId)!;
  }

  it("sends the override through the SEO plugin's canonical field, and clears it later", async () => {
    const t = await setup();
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: originalUrl });
    await approveAndConnect(t, ["_yoast_wpseo_title", "_yoast_wpseo_metadesc", "_yoast_wpseo_canonical"]);
    expect((await canonical.getCanonicalOverview(t.viewer.ctx, t.copy.page.id)).wordpressCanonicalField).toBe(true);

    const post = await publish(t);
    expect(post.meta._yoast_wpseo_canonical).toBe(originalUrl);

    // Without its original, the copy can stand alone: clearing the override must clear WordPress's field.
    // (While the original exists, clearing it makes the copy a near-duplicate again, which blocks publishing.)
    await db.page.delete({ where: { id: t.original.page.id } });
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: null });
    const again = await publish(t);
    expect(again.id).toBe(post.id);
    expect(again.meta._yoast_wpseo_canonical).toBe("");
  });

  it("refuses to publish an override WordPress can't receive, and warns when connecting", async () => {
    const t = await setup();
    await canonical.setPageCanonical(t.editor.ctx, t.copy.page.id, { canonicalUrl: originalUrl });
    await approveAndConnect(t, ["_yoast_wpseo_title", "_yoast_wpseo_metadesc"]);
    const view = await connection.getWordPressConnection(t.admin.ctx, t.website.id);
    expect(view.warnings?.join(" ")).toMatch(/canonical URL field isn't available/);

    await expect(publishing.requestPagePublish(t.admin.ctx, t.copy.page.id, { versionId: t.copy.version.id, mode: "publish" })).rejects.toMatchObject({
      name: "ConflictError",
      message: expect.stringContaining("no canonical field"),
    });
    expect((await pageRow(t.copy.page.id)).status).toBe("APPROVED");
  });
});
