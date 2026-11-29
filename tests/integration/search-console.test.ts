import { InngestTestEngine } from "@inngest/test";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, syncRange } from "@/lib/analytics/dates";
import { db, resetDatabase } from "../helpers/db";
import { FakeGoogle, type DataPoint } from "../helpers/fake-google";
import { resetIdentity, signInAs } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";

const google = vi.hoisted(() => ({ current: null as unknown as FakeGoogle }));
vi.mock("@/server/google/transport", () => ({ googleTransport: { fetch: (url: string, init: RequestInit) => google.current.fetch(url, init) } }));
vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { inngest } = await import("@/inngest/client");
const { searchConsoleSyncWorkflow } = await import("@/inngest/workflows/search-console-sync");
const connection = await import("@/server/google/connection.service");
const sync = await import("@/server/analytics/sync.service");
const analytics = await import("@/server/analytics/analytics.service");
const { resetServerEnvCache } = await import("@/lib/env");
const { addKeyword } = await import("@/server/keywords/keyword.service");
const websiteActions = await import("@/app/(app)/dashboard/websites/actions");

const send = vi.spyOn(inngest, "send");
const END = syncRange(null)!.end;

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

async function connect(t: Tenant) {
  const { url, nonce } = await connection.startGoogleConnect(t.admin.ctx, t.website.id);
  const state = new URL(url).searchParams.get("state");
  await connection.completeGoogleConnect(t.admin.ctx, { code: "good-code", state, cookieNonce: nonce });
}

/** Connected, with the matching property selected. */
async function setup(name = "Acme") {
  const t = await setupSeoTenant(name);
  await connect(t);
  await connection.selectSearchConsoleProperty(t.admin.ctx, t.website.id, { siteUrl: "sc-domain:acme-site.com" });
  return t;
}

function engine(t: Tenant, runId: string) {
  return new InngestTestEngine({
    function: searchConsoleSyncWorkflow,
    events: [{ name: "workflow/seo-sync.requested", data: { workflowRunId: runId, organizationId: t.org.id, websiteId: t.website.id } }],
  });
}

async function runSync(t: Tenant) {
  const run = await db.workflowRun.create({ data: { organizationId: t.org.id, type: "PERFORMANCE_SYNC", websiteId: t.website.id, input: {} } });
  return { runId: run.id, ...(await engine(t, run.id).execute()) };
}

/** Daily data for the last `days` days for the given pages and queries. */
function seed(pages: { url: string; clicks: number; impressions: number; position: number; queries?: string[] }[], days = 56) {
  const points: DataPoint[] = [];
  for (let d = 0; d < days; d++) {
    const date = addDays(END, -d);
    for (const p of pages) {
      const queries = p.queries ?? ["(other)"];
      for (const q of queries) {
        points.push({ date, page: p.url, query: q, clicks: Math.round(p.clicks / queries.length), impressions: Math.round(p.impressions / queries.length), position: p.position });
      }
    }
  }
  google.current.data = points;
}

describe("connecting Google", () => {
  it("stores an encrypted refresh token and the Google account", async () => {
    const t = await setupSeoTenant("Acme");
    await connect(t);
    const credential = await db.integrationCredential.findFirstOrThrow();
    expect(credential).toMatchObject({ provider: "GOOGLE_SEARCH_CONSOLE", status: "ACTIVE", externalAccountId: "seo@agency.example", websiteId: t.website.id });
    expect(credential.encryptedSecret).not.toContain("refresh-123");
    expect(JSON.stringify(credential.config)).not.toContain("refresh-123");
    const view = await connection.getSearchConsoleConnection(t.viewer.ctx, t.website.id);
    expect(view).toMatchObject({ connected: true, googleEmail: "seo@agency.example", propertyUrl: null });
    expect(JSON.stringify(view)).not.toMatch(/refresh-123|access-/);
  });

  it("rejects a callback for another user, a forged state, or another browser", async () => {
    const t = await setupSeoTenant("Acme");
    const { url, nonce } = await connection.startGoogleConnect(t.admin.ctx, t.website.id);
    const state = new URL(url).searchParams.get("state");
    await expect(connection.completeGoogleConnect(t.owner.ctx, { code: "good-code", state, cookieNonce: nonce })).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(connection.completeGoogleConnect(t.admin.ctx, { code: "good-code", state: `${state}x`, cookieNonce: nonce })).rejects.toMatchObject({ name: "ValidationError" });
    await expect(connection.completeGoogleConnect(t.admin.ctx, { code: "good-code", state, cookieNonce: "stolen" })).rejects.toMatchObject({ name: "ValidationError" });
    expect(await db.integrationCredential.count()).toBe(0);
  });

  it("requires the Search Console scope and long-term access", async () => {
    const t = await setupSeoTenant("Acme");
    google.current.scopes = ["openid", "email"];
    await expect(connect(t)).rejects.toMatchObject({ message: expect.stringContaining("Search Console access wasn't granted") });
    google.current = new FakeGoogle();
    google.current.giveRefreshToken = false;
    await expect(connect(t)).rejects.toMatchObject({ message: expect.stringContaining("long-term access") });
    expect(await db.integrationCredential.count()).toBe(0);
  });

  it("is limited to admins and owners", async () => {
    const t = await setupSeoTenant("Acme");
    await expect(connection.startGoogleConnect(t.editor.ctx, t.website.id)).rejects.toMatchObject({ name: "ForbiddenError" });
    signInAs(t.viewer.externalUserId, t.org.externalId);
    expect(await websiteActions.startSearchConsoleConnectAction(t.website.id)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("reports when Google OAuth isn't configured", async () => {
    const t = await setupSeoTenant("Acme");
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    resetServerEnvCache();
    await expect(connection.startGoogleConnect(t.admin.ctx, t.website.id)).rejects.toMatchObject({ message: expect.stringContaining("isn't configured") });
  });
});

describe("choosing a property", () => {
  it("lists only properties the account can access, matching ones first", async () => {
    const t = await setupSeoTenant("Acme");
    await connect(t);
    const options = await connection.listSearchConsoleProperties(t.admin.ctx, t.website.id);
    expect(options).toEqual([
      { siteUrl: "sc-domain:acme-site.com", permissionLevel: "siteOwner", matchesWebsite: true },
      { siteUrl: "https://other-client.com/", permissionLevel: "siteFullUser", matchesWebsite: false },
    ]);
  });

  it("refuses a property the account can't access", async () => {
    const t = await setupSeoTenant("Acme");
    await connect(t);
    for (const siteUrl of ["https://unverified.com/", "https://someone-else.com/"]) {
      await expect(connection.selectSearchConsoleProperty(t.admin.ctx, t.website.id, { siteUrl })).rejects.toMatchObject({ name: "ForbiddenError" });
    }
  });

  it("disconnects by revoking Google access and deleting the token, keeping imported data", async () => {
    const t = await setup();
    seed([{ url: "https://acme-site.com/a", clicks: 5, impressions: 50, position: 4 }], 7);
    await runSync(t);
    await connection.disconnectSearchConsole(t.admin.ctx, t.website.id);
    expect(google.current.revoked).toEqual(["refresh-123"]);
    expect(await db.integrationCredential.count()).toBe(0);
    expect(await db.performanceSnapshot.count()).toBeGreaterThan(0);
  });
});

describe("synchronising", () => {
  it("stores daily totals, page rows and page+query rows, linked to our pages and keywords", async () => {
    const t = await setup();
    const page = await db.page.create({
      data: { organizationId: t.org.id, websiteId: t.website.id, title: "Plumbing in Austin", slug: "plumbing-austin", status: "PUBLISHED", publishedUrl: "https://acme-site.com/plumbing-austin/" },
    });
    const keyword = await addKeyword(t.editor.ctx, t.website.id, { term: "Plumber Austin" });
    seed([
      { url: "https://www.acme-site.com/plumbing-austin", clicks: 20, impressions: 400, position: 4, queries: ["plumber austin", "emergency plumber"] },
      { url: "https://acme-site.com/about", clicks: 2, impressions: 40, position: 9 },
    ], 14);

    const { result, error } = await runSync(t);
    expect(error).toBeUndefined();
    expect(result).toMatchObject({ range: { end: END }, chunks: 13 }); // 90 days in weeks

    const day = new Date(`${END}T00:00:00Z`);
    const rows = await db.performanceSnapshot.findMany({ where: { date: day } });
    const totals = rows.find((r) => r.pageUrl === "" && r.query === "")!;
    expect(totals).toMatchObject({ clicks: 22, impressions: 440 });
    const pageRow = rows.find((r) => r.pageUrl === "https://www.acme-site.com/plumbing-austin" && r.query === "")!;
    expect(pageRow).toMatchObject({ clicks: 20, impressions: 400, position: 4, pageId: page.id });
    expect(rows.find((r) => r.query === "plumber austin")).toMatchObject({ keywordId: keyword.id, pageId: page.id });

    const view = await connection.getSearchConsoleConnection(t.viewer.ctx, t.website.id);
    expect(view).toMatchObject({ dataThrough: END });
    expect(view.lastSyncedAt).toBeTruthy();
  });

  it("never duplicates snapshots: re-running updates the same rows", async () => {
    const t = await setup();
    seed([{ url: "https://acme-site.com/a", clicks: 10, impressions: 100, position: 5, queries: ["a", "b"] }], 21);
    await runSync(t);
    const count = await db.performanceSnapshot.count();

    // Pretend the last sync didn't happen and import the same range again, with revised numbers.
    await db.integrationCredential.updateMany({ data: { config: { ...(await connection.getSearchConsoleConnection(t.admin.ctx, t.website.id)), dataThrough: undefined, googleEmail: "seo@agency.example", propertyUrl: "sc-domain:acme-site.com", connectedAt: new Date().toISOString() } } });
    google.current.data = google.current.data.map((d) => ({ ...d, clicks: d.clicks + 1 }));
    await runSync(t);

    expect(await db.performanceSnapshot.count()).toBe(count);
    const totals = await db.performanceSnapshot.findFirstOrThrow({ where: { date: new Date(`${END}T00:00:00Z`), pageUrl: "", query: "" } });
    expect(totals.clicks).toBe(12); // two query rows of 6
  });

  it("only fetches new days (plus a short overlap) after the first sync", async () => {
    const t = await setup();
    seed([{ url: "https://acme-site.com/a", clicks: 10, impressions: 100, position: 5 }], 7);
    await runSync(t);
    google.current.requests = [];
    const { result } = await runSync(t);
    // Only the last 3 days are re-fetched (Search Console can revise recent days).
    expect(result).toMatchObject({ range: { start: addDays(END, -2), end: END }, chunks: 1 });
    expect(google.current.analyticsRequests()).toHaveLength(3); // totals, pages, page+query
  });

  it("pages through large result sets", async () => {
    const t = await setup();
    // The range is END-7..END: a first week of 7 days × 3,700 pages = 25,900 page rows
    // (more than one 25k page), then one more day.
    const pages = Array.from({ length: 3700 }, (_, i) => ({ url: `https://acme-site.com/p${i}`, clicks: 1, impressions: 3, position: 10 }));
    seed(pages, 8);
    await db.integrationCredential.updateMany({ data: { config: { googleEmail: "seo@agency.example", propertyUrl: "sc-domain:acme-site.com", permissionLevel: "siteOwner", connectedAt: new Date().toISOString(), dataThrough: addDays(END, -5) } } });

    const { error } = await runSync(t);
    expect(error).toBeUndefined();
    const pageRequests = google.current.analyticsRequests().filter((r) => JSON.stringify((r.body as { dimensions: string[] }).dimensions) === '["date","page"]');
    expect(pageRequests.map((r) => (r.body as { startRow: number }).startRow)).toEqual([0, 25000, 0]);
    expect(await db.performanceSnapshot.count({ where: { query: "", NOT: { pageUrl: "" } } })).toBe(3700 * 8);
  }, 60_000);

  it("marks the connection expired and stops when Google access is revoked", async () => {
    const t = await setup();
    google.current.refreshRevoked = true;
    const { error } = await runSync(t);
    expect(error).toMatchObject({ name: "NonRetriableError", message: expect.stringContaining("Reconnect") });
    expect(await connection.getSearchConsoleConnection(t.admin.ctx, t.website.id)).toMatchObject({ status: "EXPIRED" });
    // No more syncs until reconnected.
    await expect(sync.requestSearchConsoleSync(t.admin.ctx, t.website.id)).rejects.toMatchObject({ message: expect.stringContaining("Reconnect") });
  });

  it("stops when the account loses access to the property", async () => {
    const t = await setup();
    google.current.sites = google.current.sites.filter((s) => !s.siteUrl.includes("acme"));
    const { error } = await runSync(t);
    expect(error).toMatchObject({ name: "NonRetriableError" });
    expect(await connection.getSearchConsoleConnection(t.admin.ctx, t.website.id)).toMatchObject({ status: "ERROR", lastError: expect.stringContaining("doesn't have access") });
  });

  it("retries later when Search Console's quota is reached", async () => {
    const t = await setup();
    seed([{ url: "https://acme-site.com/a", clicks: 1, impressions: 10, position: 5 }], 7);
    google.current.fail({ status: 429 }, (u) => u.includes("searchAnalytics"));
    const first = await runSync(t);
    expect(first.error).toMatchObject({ name: "GoogleApiError" }); // retried, not NonRetriableError
    expect(await connection.getSearchConsoleConnection(t.admin.ctx, t.website.id)).toMatchObject({ status: "ACTIVE" });
  });
});

describe("requesting a sync", () => {
  it("queues a background sync, then enforces a minimum interval", async () => {
    const t = await setup();
    await sync.requestSearchConsoleSync(t.admin.ctx, t.website.id);
    expect(send).toHaveBeenCalledTimes(1);
    await db.workflowRun.updateMany({ data: { status: "SUCCEEDED" } });
    await expect(sync.requestSearchConsoleSync(t.admin.ctx, t.website.id)).rejects.toMatchObject({ message: expect.stringContaining("last 15 minutes") });
  });

  it("requires a selected property and admin rights", async () => {
    const t = await setupSeoTenant("Acme");
    await connect(t);
    await expect(sync.requestSearchConsoleSync(t.admin.ctx, t.website.id)).rejects.toMatchObject({ message: expect.stringContaining("Choose a Search Console property") });
    await expect(sync.requestSearchConsoleSync(t.editor.ctx, t.website.id)).rejects.toMatchObject({ name: "ForbiddenError" });
  });
});

describe("analytics", () => {
  it("summarises the period with impression-weighted position and compares with the previous one", async () => {
    const t = await setup();
    seed([
      { url: "https://acme-site.com/a", clicks: 10, impressions: 100, position: 2 },
      { url: "https://acme-site.com/b", clicks: 0, impressions: 300, position: 6 },
    ], 56);
    await runSync(t);

    const overview = await analytics.getAnalyticsOverview(t.viewer.ctx, t.website.id, { days: 28 });
    if (!overview.hasData) throw new Error("expected data");
    expect(overview.totals).toEqual({ clicks: 280, impressions: 11200, ctr: 0.025, position: 5 }); // (2×100 + 6×300) / 400 = 5
    expect(overview.previousTotals.clicks).toBe(280);
    expect(overview.series).toHaveLength(28);
    expect(overview.period.end).toBe(END);
    expect(overview.pages.map((p) => p.url)).toEqual(["https://acme-site.com/a", "https://acme-site.com/b"]);
    // Page b is seen 8,400 times at position 6 with no clicks.
    expect(overview.recommendations).toEqual([expect.objectContaining({ kind: "low_ctr", url: "https://acme-site.com/b" })]);
  });

  it("counts published pages and flags ones without search data", async () => {
    const t = await setup();
    seed([{ url: "https://acme-site.com/a", clicks: 10, impressions: 100, position: 2 }], 30);
    await db.page.create({
      data: { organizationId: t.org.id, websiteId: t.website.id, title: "Quiet page", slug: "quiet", status: "PUBLISHED", publishedUrl: "https://acme-site.com/quiet/", publishedAt: new Date(Date.now() - 40 * 86_400_000) },
    });
    await runSync(t);
    const overview = await analytics.getAnalyticsOverview(t.viewer.ctx, t.website.id);
    if (!overview.hasData) throw new Error("expected data");
    expect(overview.publishedPages).toBe(1);
    expect(overview.publishedWithoutData).toBe(1);
    expect(overview.recommendations.find((r) => r.kind === "no_data")).toMatchObject({ title: "Quiet page" });
  });

  it("shows page-level performance and top queries for a published page", async () => {
    const t = await setup();
    const page = await db.page.create({
      data: { organizationId: t.org.id, websiteId: t.website.id, title: "A", slug: "a", status: "PUBLISHED", publishedUrl: "https://acme-site.com/a" },
    });
    seed([{ url: "https://acme-site.com/a", clicks: 4, impressions: 40, position: 3, queries: ["leak repair", "pipe repair"] }], 28);
    await runSync(t);
    const perf = await analytics.getPagePerformance(t.viewer.ctx, page.id);
    if (!perf.available) throw new Error("expected data");
    expect(perf.totals).toMatchObject({ clicks: 112, impressions: 1120 });
    expect(perf.queries.map((q) => q.query).sort()).toEqual(["leak repair", "pipe repair"]);
  });

  it("says when there's no data instead of showing zeros", async () => {
    const t = await setup();
    const overview = await analytics.getAnalyticsOverview(t.viewer.ctx, t.website.id);
    expect(overview).toMatchObject({ hasData: false });
    const draft = await db.page.create({ data: { organizationId: t.org.id, websiteId: t.website.id, title: "Draft", slug: "draft" } });
    expect(await analytics.getPagePerformance(t.viewer.ctx, draft.id)).toEqual({ available: false, reason: "not_published" });
  });

  it("keeps each organization's data private", async () => {
    const a = await setup("Acme");
    const b = await setupSeoTenant("Bravo");
    seed([{ url: "https://acme-site.com/a", clicks: 10, impressions: 100, position: 2 }], 7);
    await runSync(a);
    await expect(analytics.getAnalyticsOverview(b.owner.ctx, a.website.id)).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(connection.listSearchConsoleProperties(b.owner.ctx, a.website.id)).rejects.toMatchObject({ name: "NotFoundError" });
    expect(await analytics.getAnalyticsOverview(b.owner.ctx, b.website.id)).toMatchObject({ hasData: false });
  });
});
