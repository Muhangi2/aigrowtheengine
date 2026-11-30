import { InngestTestEngine } from "@inngest/test";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { FakeGoogle } from "../helpers/fake-google";
import { resetIdentity } from "../helpers/identity";
import { createPageWithDocument, qualityDoc } from "../helpers/pages";
import { setupSeoTenant } from "../helpers/seo";

const google = vi.hoisted(() => ({ current: null as unknown as FakeGoogle }));
vi.mock("@/server/google/transport", () => ({ googleTransport: { fetch: (url: string, init: RequestInit) => google.current.fetch(url, init) } }));
vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { inngest } = await import("@/inngest/client");
const { indexInspectionWorkflow } = await import("@/inngest/workflows/index-inspection");
const connection = await import("@/server/google/connection.service");
const indexing = await import("@/server/indexing/indexing.service");
const { resetServerEnvCache } = await import("@/lib/env");

const send = vi.spyOn(inngest, "send");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
  google.current = new FakeGoogle();
  process.env.GOOGLE_OAUTH_CLIENT_ID = "client-id";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "client-secret";
  resetServerEnvCache();
  send.mockReset();
  send.mockResolvedValue({ ids: ["evt"] } as never);
});

afterEach(() => {
  delete process.env.GOOGLE_OAUTH_CLIENT_ID;
  delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  resetServerEnvCache();
});

afterAll(async () => {
  await db.$disconnect();
});

type Tenant = Awaited<ReturnType<typeof setupSeoTenant>>;

/** Connected to Search Console, with the matching property selected. */
async function setup(name = "Acme") {
  const t = await setupSeoTenant(name);
  const { url, nonce } = await connection.startGoogleConnect(t.admin.ctx, t.website.id);
  await connection.completeGoogleConnect(t.admin.ctx, { code: "good-code", state: new URL(url).searchParams.get("state"), cookieNonce: nonce });
  await connection.selectSearchConsoleProperty(t.admin.ctx, t.website.id, { siteUrl: `sc-domain:${name.toLowerCase()}-site.com` });
  return t;
}

/** A published page live at https://<site>/<city-slug>. */
async function livePage(t: Tenant, city: string, seed: number, extra: { publishedUrl?: string; canonicalUrl?: string } = {}) {
  const { page } = await createPageWithDocument(t, qualityDoc(city, seed));
  const website = await db.website.findUniqueOrThrow({ where: { id: t.website.id } });
  const publishedUrl = extra.publishedUrl ?? `${website.baseUrl}/${page.slug}/`;
  await db.page.update({ where: { id: page.id }, data: { status: "PUBLISHED", publishedUrl, publishedAt: new Date(), canonicalUrl: extra.canonicalUrl ?? null } });
  return { ...page, publishedUrl };
}

async function runCheck(t: Tenant) {
  const run = await db.workflowRun.create({ data: { organizationId: t.org.id, type: "INDEX_INSPECTION", websiteId: t.website.id, input: {} } });
  const engine = new InngestTestEngine({
    function: indexInspectionWorkflow,
    events: [{ name: "workflow/index-inspection.requested", data: { workflowRunId: run.id, organizationId: t.org.id, websiteId: t.website.id } }],
  });
  return { runId: run.id, ...(await engine.execute()) };
}

describe("inspecting one page", () => {
  it("records an indexed page and its diagnosis", async () => {
    const t = await setup();
    const page = await livePage(t, "Austin", 1);
    google.current.indexed(page.publishedUrl);

    expect(await indexing.inspectPageNow(t.editor.ctx, page.id)).toEqual({ state: "INDEXED" });
    const row = await db.page.findUniqueOrThrow({ where: { id: page.id } });
    expect(row.indexState).toBe("INDEXED");
    expect(row.indexCheckedAt).toBeInstanceOf(Date);

    const view = await indexing.getPageIndexing(t.viewer.ctx, page.id);
    expect(view.latest).toMatchObject({ state: "INDEXED", coverageState: "Submitted and indexed", url: page.publishedUrl, expectedCanonical: page.publishedUrl });
    expect(view.latest?.inspectionLink).toContain("search.google.com");
    expect(view.issues).toEqual([]);
    expect(view.canInspect).toBe(true);

    const [request] = google.current.inspectionRequests();
    expect(request.body).toMatchObject({ inspectionUrl: page.publishedUrl, siteUrl: "sc-domain:acme-site.com", languageCode: "en" });
  });

  it("explains a page Google hasn't indexed", async () => {
    const t = await setup();
    const page = await livePage(t, "Austin", 1);
    await indexing.inspectPageNow(t.editor.ctx, page.id);
    const view = await indexing.getPageIndexing(t.viewer.ctx, page.id);
    expect(view.latest?.state).toBe("NOT_INDEXED");
    expect(view.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "not_indexed", severity: "warn", message: expect.stringContaining("URL is unknown to Google") }),
        expect.objectContaining({ code: "no_sitemap", severity: "warn" }),
      ]),
    );
  });

  it("flags noindex and a canonical Google disagrees with", async () => {
    const t = await setup();
    const page = await livePage(t, "Austin", 1);
    google.current.indexed(page.publishedUrl, {
      verdict: "FAIL",
      coverageState: "Excluded by ‘noindex’ tag",
      indexingState: "BLOCKED_BY_META_TAG",
      googleCanonical: "https://acme-site.com/other/",
    });
    await indexing.inspectPageNow(t.editor.ctx, page.id);
    const view = await indexing.getPageIndexing(t.viewer.ctx, page.id);
    expect(view.latest?.state).toBe("BLOCKED");
    expect(view.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["noindex_meta", "google_canonical_mismatch"]));
  });

  it("treats a page that defers to another canonical as not indexed by design", async () => {
    const t = await setup();
    const page = await livePage(t, "Austin", 1, { canonicalUrl: "https://acme-site.com/original" });
    google.current.inspections.set(page.publishedUrl, {
      verdict: "NEUTRAL",
      coverageState: "Alternate page with proper canonical tag",
      googleCanonical: "https://acme-site.com/original",
      userCanonical: "https://acme-site.com/original",
    });
    await indexing.inspectPageNow(t.editor.ctx, page.id);
    const view = await indexing.getPageIndexing(t.viewer.ctx, page.id);
    expect(view.latest?.expectedCanonical).toBe("https://acme-site.com/original");
    expect(view.issues).toEqual([expect.objectContaining({ code: "canonical_elsewhere", severity: "info" })]);
  });

  it("only inspects live pages on the website's own domain", async () => {
    const t = await setup();
    const { page: draft } = await createPageWithDocument(t, qualityDoc("Dallas", 3));
    await expect(indexing.inspectPageNow(t.editor.ctx, draft.id)).rejects.toMatchObject({ name: "ConflictError" });
    const staging = await livePage(t, "Austin", 1, { publishedUrl: "https://staging.wpengine.com/austin/" });
    await expect(indexing.inspectPageNow(t.editor.ctx, staging.id)).rejects.toMatchObject({ message: expect.stringContaining("own domain") });
    expect((await indexing.getPageIndexing(t.viewer.ctx, staging.id)).unavailableReason).toMatch(/staging/);
    expect(google.current.inspectionRequests()).toHaveLength(0);
  });

  it("marks the connection expired when Google access was revoked", async () => {
    const t = await setup();
    const page = await livePage(t, "Austin", 1);
    google.current.refreshRevoked = true;
    await expect(indexing.inspectPageNow(t.editor.ctx, page.id)).rejects.toMatchObject({ name: "GoogleApiError", kind: "expired" });
    expect((await db.integrationCredential.findFirstOrThrow()).status).toBe("EXPIRED");
    expect(await db.indexInspection.count()).toBe(0);
  });

  it("needs edit permission, and keeps organizations apart", async () => {
    const t = await setup();
    const page = await livePage(t, "Austin", 1);
    await expect(indexing.inspectPageNow(t.viewer.ctx, page.id)).rejects.toMatchObject({ name: "ForbiddenError" });
    const other = await setupSeoTenant("Bravo");
    await expect(indexing.inspectPageNow(other.admin.ctx, page.id)).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(indexing.getPageIndexing(other.admin.ctx, page.id)).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(indexing.getWebsiteIndexing(other.admin.ctx, t.website.id)).rejects.toMatchObject({ name: "NotFoundError" });
  });
});

describe("the scheduled check", () => {
  it("inspects every live page and summarises coverage", async () => {
    const t = await setup();
    const a = await livePage(t, "Austin", 1);
    const b = await livePage(t, "Dallas", 2);
    await livePage(t, "Houston", 3, { publishedUrl: "https://staging.wpengine.com/houston/" });
    google.current.indexed(a.publishedUrl);

    const { result, error } = await runCheck(t);
    expect(error).toBeUndefined();
    expect(result).toMatchObject({ pages: 2, inspected: 2, counts: { INDEXED: 1, NOT_INDEXED: 1 } });

    const summary = await indexing.getWebsiteIndexing(t.viewer.ctx, t.website.id);
    expect(summary).toMatchObject({ livePages: 2, counts: { INDEXED: 1, NOT_INDEXED: 1, UNCHECKED: 0 } });
    expect(summary.problems).toEqual([expect.objectContaining({ id: b.id, state: "NOT_INDEXED" })]);
  });

  it("re-checks problem pages sooner than indexed ones", async () => {
    const t = await setup();
    const a = await livePage(t, "Austin", 1);
    const b = await livePage(t, "Dallas", 2);
    google.current.indexed(a.publishedUrl);
    await runCheck(t);

    const now = Date.now();
    const daysAgo = (n: number) => new Date(now - n * 24 * 60 * 60 * 1000);
    await db.page.update({ where: { id: a.id }, data: { indexCheckedAt: daysAgo(3) } });
    await db.page.update({ where: { id: b.id }, data: { indexCheckedAt: daysAgo(3) } });
    let plan = await indexing.planIndexCheck(t.org.id, t.website.id);
    expect(plan.batches.flat()).toEqual([b.id]);

    await db.page.update({ where: { id: a.id }, data: { indexCheckedAt: daysAgo(8) } });
    plan = await indexing.planIndexCheck(t.org.id, t.website.id);
    expect(plan.batches.flat().sort()).toEqual([a.id, b.id].sort());
  });

  it("doesn't record a page twice when a batch is retried", async () => {
    const t = await setup();
    const a = await livePage(t, "Austin", 1);
    const run = await db.workflowRun.create({ data: { organizationId: t.org.id, type: "INDEX_INSPECTION", websiteId: t.website.id, input: {} } });
    await indexing.inspectBatch(t.org.id, t.website.id, run.id, [a.id]);
    const again = await indexing.inspectBatch(t.org.id, t.website.id, run.id, [a.id]);
    expect(again.inspected).toBe(0);
    expect(await db.indexInspection.count({ where: { pageId: a.id } })).toBe(1);
  });

  it("keeps going when Google rejects one URL, and retries on quota errors", async () => {
    const t = await setup();
    const a = await livePage(t, "Austin", 1);
    google.current.fail({ status: 400, body: { error: { message: "Invalid URL" } } }, (url) => url.includes("urlInspection"));
    const run = await db.workflowRun.create({ data: { organizationId: t.org.id, type: "INDEX_INSPECTION", websiteId: t.website.id, input: {} } });
    const result = await indexing.inspectBatch(t.org.id, t.website.id, run.id, [a.id]);
    expect(result.counts).toEqual({ UNKNOWN: 1 });
    expect(await db.indexInspection.findFirstOrThrow()).toMatchObject({ state: "UNKNOWN", error: expect.stringContaining("Invalid URL") });

    const b = await livePage(t, "Dallas", 2);
    google.current.fail({ status: 429 }, (url) => url.includes("urlInspection"));
    await expect(indexing.inspectBatch(t.org.id, t.website.id, run.id, [b.id])).rejects.toMatchObject({ kind: "quota", retryable: true });
  });

  it("queues checks only for connected websites, once a day", async () => {
    const t = await setup();
    await setupSeoTenant("Bravo"); // not connected
    expect(await indexing.websitesDueForIndexCheck()).toEqual([{ organizationId: t.org.id, websiteId: t.website.id }]);
    const first = await indexing.enqueueIndexCheck({ kind: "system", organizationId: t.org.id, trigger: "SCHEDULE" }, t.org.id, t.website.id, { dateKey: "2026-12-01" });
    const second = await indexing.enqueueIndexCheck({ kind: "system", organizationId: t.org.id, trigger: "SCHEDULE" }, t.org.id, t.website.id, { dateKey: "2026-12-01" });
    expect(second).toMatchObject({ deduplicated: true, run: { id: first.run.id } });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ name: "workflow/index-inspection.requested", data: { websiteId: t.website.id } });
  });

  it("lets admins start a check, but not viewers", async () => {
    const t = await setup();
    await expect(indexing.requestWebsiteIndexCheck(t.viewer.ctx, t.website.id)).rejects.toMatchObject({ name: "ForbiddenError" });
    const { run } = await indexing.requestWebsiteIndexCheck(t.admin.ctx, t.website.id);
    expect(await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ type: "INDEX_INSPECTION", websiteId: t.website.id, trigger: "USER" });
  });
});
