import { InngestTestEngine } from "@inngest/test";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { EDITOR_CAPS, FakeWordPress } from "../helpers/fake-wordpress";
import { resetIdentity, signInAs } from "../helpers/identity";
import { createPageWithDocument, qualityDoc } from "../helpers/pages";
import { setupSeoTenant } from "../helpers/seo";

const wp = vi.hoisted(() => ({ current: null as unknown as FakeWordPress }));
vi.mock("@/server/wordpress/transport", () => ({ wordpressTransport: { fetch: (url: string, init: RequestInit) => wp.current.fetch(url, init) } }));
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.216.34" }] }));
vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { inngest } = await import("@/inngest/client");
const { pagePublishWorkflow } = await import("@/inngest/workflows/page-publish");
const connection = await import("@/server/wordpress/connection.service");
const publishing = await import("@/server/wordpress/publish.service");
const lifecycle = await import("@/server/pages/page-lifecycle.service");
const editor = await import("@/server/pages/page-editor.service");
const pageActions = await import("@/app/(app)/dashboard/pages/actions");
const websiteActions = await import("@/app/(app)/dashboard/websites/actions");

const send = vi.spyOn(inngest, "send");
const PASSWORD = "abcdEFGH1234ijklMNOP5678";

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

const connectInput = (overrides: Record<string, unknown> = {}) => ({
  siteUrl: wp.current.base,
  username: "aige-editor",
  applicationPassword: "abcd EFGH 1234 ijkl MNOP 5678",
  postType: "pages",
  ...overrides,
});

/** A tenant whose website is connected and has an approved page. */
async function setup(name = "Acme") {
  const t = await setupSeoTenant(name);
  await connection.connectWordPress(t.admin.ctx, t.website.id, connectInput());
  const { page, version } = await createPageWithDocument(t, qualityDoc("Austin", 1));
  await lifecycle.submitPageForApproval(t.editor.ctx, page.id, { versionId: version.id });
  await lifecycle.approvePage(t.admin.ctx, page.id, { versionId: version.id });
  return { ...t, page, version };
}

async function request(t: Awaited<ReturnType<typeof setup>>, mode: "draft" | "publish", versionId = t.version.id) {
  const { run } = await publishing.requestPagePublish(t.admin.ctx, t.page.id, { versionId, mode });
  return run.id;
}

function engine(t: { org: { id: string }; page: { id: string } }, runId: string, versionId: string, mode: "draft" | "publish") {
  return new InngestTestEngine({
    function: pagePublishWorkflow,
    events: [{ name: "workflow/page-publish.requested", data: { workflowRunId: runId, organizationId: t.org.id, pageId: t.page.id, pageVersionId: versionId, mode } }],
  });
}

const pageRow = (id: string) => db.page.findUniqueOrThrow({ where: { id } });

describe("connecting WordPress", () => {
  it("verifies, then stores the credentials encrypted, and only shows a redacted summary", async () => {
    const t = await setupSeoTenant("Acme");
    const view = await connection.connectWordPress(t.admin.ctx, t.website.id, connectInput());

    expect(view).toMatchObject({ connected: true, status: "ACTIVE", siteName: "Client Site", username: "aige-editor", postType: "pages", roles: ["editor"] });
    expect(JSON.stringify(view)).not.toContain(PASSWORD);

    const stored = await db.integrationCredential.findFirstOrThrow();
    expect(stored.encryptedSecret).not.toContain(PASSWORD);
    expect(stored.encryptedSecret).not.toContain("aige-editor");
    expect(JSON.stringify(stored.config)).not.toContain(PASSWORD);

    const audit = await db.auditEvent.findFirstOrThrow({ where: { action: "integration.wordpress_connected" } });
    expect(JSON.stringify(audit.metadata)).not.toContain(PASSWORD);
  });

  it("rejects wrong credentials without storing anything", async () => {
    const t = await setupSeoTenant("Acme");
    await expect(
      connection.connectWordPress(t.admin.ctx, t.website.id, connectInput({ applicationPassword: "zzzz zzzz zzzz zzzz zzzz zzzz" })),
    ).rejects.toMatchObject({ name: "ValidationError", message: expect.stringContaining("rejected the username or Application Password") });
    expect(await db.integrationCredential.count()).toBe(0);
  });

  it("rejects a user who can't publish pages, and warns about administrators", async () => {
    const t = await setupSeoTenant("Acme");
    wp.current.user.roles = ["author"];
    wp.current.user.capabilities = { edit_posts: true, publish_posts: true, edit_published_posts: true };
    await expect(connection.connectWordPress(t.admin.ctx, t.website.id, connectInput())).rejects.toMatchObject({
      message: expect.stringContaining("can't publish pages"),
    });

    wp.current.user.roles = ["administrator"];
    wp.current.user.capabilities = { ...EDITOR_CAPS, manage_options: true };
    const view = await connection.connectWordPress(t.admin.ctx, t.website.id, connectInput());
    expect(view.warnings?.join(" ")).toMatch(/administrator.*least privilege/);
  });

  it("warns when structured data would be stripped, and detects SEO plugin fields", async () => {
    const t = await setupSeoTenant("Acme");
    wp.current.user.capabilities = { ...EDITOR_CAPS, unfiltered_html: false };
    wp.current.registeredMeta = ["_yoast_wpseo_title", "_yoast_wpseo_metadesc"];
    wp.current.addForeignPost("pages", "about");
    const view = await connection.connectWordPress(t.admin.ctx, t.website.id, connectInput());
    expect(view.warnings?.join(" ")).toMatch(/strip structured data/);
    expect(view.seoPlugin).toBe("Yoast SEO");
  });

  it("re-verifies and records a revoked password", async () => {
    const t = await setupSeoTenant("Acme");
    await connection.connectWordPress(t.admin.ctx, t.website.id, connectInput());
    wp.current.user.password = "newPASSWORD1234newPASSWO";
    const view = await connection.verifyWordPressConnection(t.admin.ctx, t.website.id);
    expect(view).toMatchObject({ status: "ERROR", lastError: expect.stringContaining("rejected") });
  });

  it("is limited to admins and owners, within the organization", async () => {
    const a = await setupSeoTenant("Alpha");
    const b = await setupSeoTenant("Bravo");
    await expect(connection.connectWordPress(a.editor.ctx, a.website.id, connectInput())).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(connection.connectWordPress(a.owner.ctx, b.website.id, connectInput())).rejects.toMatchObject({ name: "NotFoundError" });
    signInAs(a.editor.externalUserId, a.org.externalId);
    expect(await websiteActions.connectWordPressAction(a.website.id, connectInput())).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("disconnects by deleting the stored credentials", async () => {
    const t = await setupSeoTenant("Acme");
    await connection.connectWordPress(t.admin.ctx, t.website.id, connectInput());
    await connection.disconnectWordPress(t.admin.ctx, t.website.id);
    expect(await db.integrationCredential.count()).toBe(0);
    expect(await connection.getWordPressConnection(t.viewer.ctx, t.website.id)).toEqual({ connected: false, status: null });
  });
});

describe("publishing", () => {
  it("publishes an approved page, storing the post ID and URL", async () => {
    const t = await setup();
    const runId = await request(t, "publish");
    expect((await pageRow(t.page.id)).status).toBe("PUBLISHING"); // locked while the job runs

    const { result, error } = await engine(t, runId, t.version.id, "publish").execute();
    expect(error).toBeUndefined();

    const post = [...wp.current.posts.values()][0];
    expect(post).toMatchObject({ type: "pages", status: "publish", slug: "emergency-plumbing-austin", title: "Emergency Plumbing in Austin" });
    expect(post.content).toContain("<h2>Part 1 for Austin</h2>");
    expect(post.content).toContain('<script type="application/ld+json">'); // the user may post JSON-LD
    expect(post.content).toContain('"@type":"WebPage"'); // structured data is built from the page, not just the AI's
    expect(post.content).toContain('"@type":"BreadcrumbList"');
    expect(post.content).toContain(`aige:page=${t.page.id}`);

    const page = await pageRow(t.page.id);
    expect(page).toMatchObject({
      status: "PUBLISHED",
      externalId: String(post.id),
      externalPostType: "pages",
      externalStatus: "publish",
      publishedUrl: "https://wp.example.com/emergency-plumbing-austin/",
      publishedVersionId: t.version.id,
      lastSyncedVersionId: t.version.id,
    });
    expect(result).toMatchObject({ postId: post.id, status: "publish", action: "PUBLISH" });

    const record = await db.publishRecord.findFirstOrThrow({ where: { workflowRunId: runId } });
    expect(record).toMatchObject({ action: "PUBLISH", status: "SUCCEEDED", externalId: String(post.id), externalUrl: page.publishedUrl, publishedById: t.admin.user.id });
    expect(await db.auditEvent.count({ where: { action: "page.published", entityId: t.page.id } })).toBe(1);
  });

  it("creates a WordPress draft without going live", async () => {
    const t = await setup();
    const runId = await request(t, "draft");
    await engine(t, runId, t.version.id, "draft").execute();

    expect([...wp.current.posts.values()][0].status).toBe("draft");
    const page = await pageRow(t.page.id);
    expect(page).toMatchObject({ status: "APPROVED", externalStatus: "draft", publishedUrl: null, publishedVersionId: null });
    expect(await db.publishRecord.findFirstOrThrow()).toMatchObject({ action: "SYNC_DRAFT", status: "SUCCEEDED" });
  });

  it("updates the same post for later versions instead of creating another", async () => {
    const t = await setup();
    await engine(t, await request(t, "publish"), t.version.id, "publish").execute();

    // Edit → submit → approve → publish again.
    const v2 = await editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.version.id, document: qualityDoc("Austin", 1, { h1: "Emergency Plumbers in Austin" }) });
    await lifecycle.submitPageForApproval(t.editor.ctx, t.page.id, { versionId: v2.id });
    await lifecycle.approvePage(t.admin.ctx, t.page.id, { versionId: v2.id });
    const runId = await request(t, "publish", v2.id);
    const { result } = await engine(t, runId, v2.id, "publish").execute();

    expect(wp.current.countPosts()).toBe(1);
    expect([...wp.current.posts.values()][0].title).toBe("Emergency Plumbers in Austin");
    expect(result).toMatchObject({ action: "UPDATE" });
    expect((await pageRow(t.page.id)).publishedVersionId).toBe(v2.id);
  });

  it("doesn't duplicate the post when a create's response is lost and the step retries", async () => {
    const t = await setup();
    const runId = await request(t, "publish");
    wp.current.loseNextCreateResponse();

    const first = await engine(t, runId, t.version.id, "publish").execute();
    // Not a NonRetriableError, so Inngest retries it (the engine serialises errors to name/message).
    expect(first.error).toMatchObject({ name: "WordPressError", message: "Couldn't connect to the WordPress site." });
    expect(wp.current.countPosts()).toBe(1); // created on WordPress, but we never heard back

    const retry = await engine(t, runId, t.version.id, "publish").execute();
    expect(retry.error).toBeUndefined();
    expect(wp.current.countPosts()).toBe(1); // adopted by its marker, not recreated
    expect(await db.publishRecord.count({ where: { workflowRunId: runId } })).toBe(1);
    expect((await pageRow(t.page.id)).status).toBe("PUBLISHED");
  });

  it("recreates the post if it was deleted in WordPress", async () => {
    const t = await setup();
    await engine(t, await request(t, "draft"), t.version.id, "draft").execute();
    wp.current.posts.clear();
    const { error } = await engine(t, await request(t, "publish"), t.version.id, "publish").execute();
    expect(error).toBeUndefined();
    expect(wp.current.countPosts()).toBe(1);
  });

  it("never overwrites a WordPress page it didn't create", async () => {
    const t = await setup();
    const foreignId = wp.current.addForeignPost("pages", "emergency-plumbing-austin");
    const runId = await request(t, "publish");
    const { error } = await engine(t, runId, t.version.id, "publish").execute();

    expect(error).toMatchObject({ name: "NonRetriableError", message: expect.stringContaining("wasn't created by Rankwell") });
    expect(wp.current.posts.get(foreignId)?.content).toBe("<p>Hand-written page</p>");
    expect(wp.current.countPosts()).toBe(1);
  });

  it("retries temporary WordPress failures", async () => {
    const t = await setup();
    const runId = await request(t, "publish");
    wp.current.fail({ kind: "status", status: 503 }, (m) => m === "POST");
    const first = await engine(t, runId, t.version.id, "publish").execute();
    expect(first.error).toMatchObject({ name: "WordPressError" }); // retried, not NonRetriableError

    const retry = await engine(t, runId, t.version.id, "publish").execute();
    expect(retry.error).toBeUndefined();
    expect(wp.current.countPosts()).toBe(1);
  });

  it("fails fast on revoked credentials and flags the connection", async () => {
    const t = await setup();
    const runId = await request(t, "publish");
    wp.current.user.password = "revokedPASSWORD123456789";
    const { error } = await engine(t, runId, t.version.id, "publish").execute();
    expect(error).toMatchObject({ name: "NonRetriableError" });
    expect(await db.integrationCredential.findFirstOrThrow()).toMatchObject({ status: "ERROR", lastError: expect.stringContaining("rejected") });
  });

  it("records a final failure on the page and the publish record", async () => {
    const t = await setup();
    const runId = await request(t, "publish");
    wp.current.fail({ kind: "status", status: 500 }, () => true, 10);
    await engine(t, runId, t.version.id, "publish").execute();

    // What the workflow's failure handler runs after the last retry:
    await publishing.failPublish(t.org.id, runId, t.page.id, "The WordPress site had an error (HTTP 500).");
    expect(await pageRow(t.page.id)).toMatchObject({ status: "FAILED", statusMessage: "The WordPress site had an error (HTTP 500)." });
    expect(await db.publishRecord.findFirstOrThrow({ where: { workflowRunId: runId } })).toMatchObject({ status: "FAILED", errorMessage: expect.stringContaining("HTTP 500") });

    // A failed page can be published again once WordPress recovers.
    wp.current = new FakeWordPress();
    const again = await request(t, "publish");
    const { error } = await engine(t, again, t.version.id, "publish").execute();
    expect(error).toBeUndefined();
    expect((await pageRow(t.page.id)).status).toBe("PUBLISHED");
  });

  it("keeps credentials out of workflow step results", async () => {
    const t = await setup();
    const runId = await request(t, "publish");
    const { state } = await engine(t, runId, t.version.id, "publish").execute();
    const stepResults = JSON.stringify(await Promise.all(Object.values(state).map((p) => p.catch((e: unknown) => String(e)))));
    expect(stepResults).not.toContain(PASSWORD);
    expect(stepResults).not.toContain(Buffer.from(`aige-editor:${PASSWORD}`).toString("base64"));
  });

  it("marks the opportunity completed when its page goes live", async () => {
    const t = await setup();
    const opportunity = await db.seoOpportunity.create({
      data: {
        organizationId: t.org.id,
        websiteId: t.website.id,
        pageId: t.page.id,
        templateKey: "service-location",
        title: "Emergency plumbing in Austin",
        intent: "TRANSACTIONAL",
        dedupeKey: "x",
        status: "IN_PROGRESS",
      },
    });
    await engine(t, await request(t, "publish"), t.version.id, "publish").execute();
    expect((await db.seoOpportunity.findUniqueOrThrow({ where: { id: opportunity.id } })).status).toBe("COMPLETED");
  });
});

describe("publishing rules", () => {
  it("only publishes approved versions", async () => {
    const t = await setupSeoTenant("Acme");
    await connection.connectWordPress(t.admin.ctx, t.website.id, connectInput());
    const { page, version } = await createPageWithDocument(t, qualityDoc("Austin", 1));
    await expect(publishing.requestPagePublish(t.admin.ctx, page.id, { versionId: version.id, mode: "publish" })).rejects.toMatchObject({
      name: "ConflictError",
      message: expect.stringContaining("hasn't been approved"),
    });
    await expect(publishing.requestPagePublish(t.admin.ctx, page.id, { versionId: version.id, mode: "draft" })).rejects.toMatchObject({ name: "ConflictError" });
    expect(send).not.toHaveBeenCalled();
    expect((await pageRow(page.id)).status).toBe("DRAFT");
  });

  it("refuses a version edited after approval", async () => {
    const t = await setup();
    const v2 = await editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.version.id, document: qualityDoc("Austin", 1, { h1: "Changed after approval" }) });
    await expect(publishing.requestPagePublish(t.admin.ctx, t.page.id, { versionId: t.version.id, mode: "publish" })).rejects.toMatchObject({ name: "ConflictError" });
    await expect(publishing.requestPagePublish(t.admin.ctx, t.page.id, { versionId: v2.id, mode: "publish" })).rejects.toMatchObject({
      message: expect.stringContaining("hasn't been approved"),
    });
  });

  it("is limited to admins and owners", async () => {
    const t = await setup();
    await expect(publishing.requestPagePublish(t.editor.ctx, t.page.id, { versionId: t.version.id, mode: "publish" })).rejects.toMatchObject({ name: "ForbiddenError" });
    signInAs(t.editor.externalUserId, t.org.externalId);
    expect(await pageActions.publishPageAction(t.page.id, { versionId: t.version.id, mode: "publish" })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("requires a healthy WordPress connection", async () => {
    const t = await setup();
    await db.integrationCredential.updateMany({ data: { status: "ERROR" } });
    await expect(request(t, "publish")).rejects.toMatchObject({ message: expect.stringContaining("needs attention") });
    await db.integrationCredential.deleteMany();
    await expect(request(t, "publish")).rejects.toMatchObject({ message: expect.stringContaining("Connect this website to WordPress") });
  });

  it("won't take a live page offline by sending a draft", async () => {
    const t = await setup();
    await engine(t, await request(t, "publish"), t.version.id, "publish").execute();
    await expect(request(t, "draft")).rejects.toMatchObject({ message: expect.stringContaining("live on WordPress") });
  });

  it("locks editing while publishing, and returns the same job if asked twice", async () => {
    const t = await setup();
    await request(t, "publish");
    await expect(
      editor.savePageVersion(t.editor.ctx, t.page.id, { baseVersionId: t.version.id, document: qualityDoc("Austin", 1, { h1: "Sneaky edit" }) }),
    ).rejects.toMatchObject({ name: "ConflictError" });
    // Already PUBLISHING: a second request is refused rather than starting another job.
    await expect(request(t, "publish")).rejects.toMatchObject({ name: "ConflictError" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("unlocks the page if the job can't be queued", async () => {
    const t = await setup();
    send.mockRejectedValueOnce(new Error("Inngest is down"));
    await expect(request(t, "publish")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect((await pageRow(t.page.id)).status).toBe("FAILED");
  });

  it("frees pages stuck in PUBLISHING once no publish job is active", async () => {
    const t = await setup();
    await db.page.update({ where: { id: t.page.id }, data: { status: "PUBLISHING" } });
    expect(await lifecycle.failStuckPublishingPages()).toBe(1);
    expect((await pageRow(t.page.id)).status).toBe("FAILED");
  });

  it("shows publishing status and history to every role", async () => {
    const t = await setup();
    await engine(t, await request(t, "publish"), t.version.id, "publish").execute();
    const status = await publishing.getPublishingStatus(t.viewer.ctx, t.page.id);
    expect(status.records).toHaveLength(1);
    expect(status.connection).toEqual({ status: "ACTIVE", siteUrl: wp.current.base });
    expect(status.editUrl).toMatch(/\/wp-admin\/post\.php\?post=\d+&action=edit$/);
    expect(status.latestRun).toMatchObject({ type: "PAGE_PUBLISH" });
    await expect(publishing.getPublishingStatus((await setupSeoTenant("Other")).owner.ctx, t.page.id)).rejects.toMatchObject({ name: "NotFoundError" });
  });
});
