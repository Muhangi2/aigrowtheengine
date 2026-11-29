import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeGoogle } from "../helpers/fake-google";

const google = vi.hoisted(() => ({ current: null as unknown as FakeGoogle }));
vi.mock("@/server/google/transport", () => ({ googleTransport: { fetch: (url: string, init: RequestInit) => google.current.fetch(url, init) } }));

const { addDays, chunkRange, syncRange } = await import("@/lib/analytics/dates");
const { findPagesToImprove } = await import("@/lib/analytics/recommendations");
const { buildAuthorizationUrl, signState, verifyState, SEARCH_CONSOLE_SCOPE } = await import("@/server/google/oauth");
const { querySearchAnalytics, listSites } = await import("@/server/google/search-console.client");
const { resetServerEnvCache } = await import("@/lib/env");

beforeEach(() => {
  google.current = new FakeGoogle();
  process.env.GOOGLE_OAUTH_CLIENT_ID = "client-id";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "client-secret";
  resetServerEnvCache();
});
afterEach(() => {
  delete process.env.GOOGLE_OAUTH_CLIENT_ID;
  delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  resetServerEnvCache();
});

describe("sync date ranges", () => {
  const now = new Date("2026-11-29T12:00:00Z");

  it("backfills 90 days the first time, stopping 3 days back for final data", () => {
    // 90 days inclusive: 29 Aug – 26 Nov.
    expect(syncRange(null, now)).toEqual({ start: "2026-08-29", end: "2026-11-26" });
  });

  it("re-fetches a 3-day overlap on later syncs", () => {
    expect(syncRange("2026-11-20", now)).toEqual({ start: "2026-11-18", end: "2026-11-26" });
  });

  it("has nothing to do when already up to date", () => {
    expect(syncRange("2026-11-29", now)).toBeNull();
  });

  it("splits ranges into weekly chunks", () => {
    expect(chunkRange({ start: "2026-11-01", end: "2026-11-16" })).toEqual([
      { start: "2026-11-01", end: "2026-11-07" },
      { start: "2026-11-08", end: "2026-11-14" },
      { start: "2026-11-15", end: "2026-11-16" },
    ]);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});

describe("pages that may need improvement", () => {
  const page = (overrides: Partial<Parameters<typeof findPagesToImprove>[0][number]>) => ({
    pageId: "p",
    url: "https://acme.com/p",
    title: "P",
    clicks: 10,
    impressions: 100,
    ctr: 0.1,
    position: 3,
    previousClicks: 10,
    previousImpressions: 100,
    ...overrides,
  });

  it("flags pages seen often but rarely clicked", () => {
    const [r] = findPagesToImprove([page({ impressions: 1000, clicks: 5, ctr: 0.005, position: 4 })], [], "2026-11-26");
    expect(r).toMatchObject({ kind: "low_ctr", suggestion: expect.stringContaining("title and meta description") });
  });

  it("flags pages just off page one", () => {
    expect(findPagesToImprove([page({ position: 12.4, impressions: 300, ctr: 0.05 })], [], "2026-11-26")[0].kind).toBe("striking_distance");
  });

  it("flags falling clicks, and puts that first for a page", () => {
    const [r, ...rest] = findPagesToImprove([page({ previousClicks: 100, clicks: 50, impressions: 900, ctr: 0.005, position: 5 })], [], "2026-11-26");
    expect(r.kind).toBe("declining");
    expect(r.finding).toMatch(/50% lower/);
    expect(rest).toEqual([]); // one recommendation per page
  });

  it("ignores healthy pages and small samples", () => {
    expect(findPagesToImprove([page({}), page({ pageId: "q", previousClicks: 5, clicks: 1 })], [], "2026-11-26")).toEqual([]);
  });

  it("notes published pages without search data, without claiming they aren't indexed", () => {
    const published = [
      { pageId: "old", title: "Old", url: "https://acme.com/old", publishedAt: "2026-10-01T00:00:00Z" },
      { pageId: "new", title: "New", url: "https://acme.com/new", publishedAt: "2026-11-20T00:00:00Z" },
    ];
    const recs = findPagesToImprove([], published, "2026-11-26");
    expect(recs.map((r) => r.pageId)).toEqual(["old"]); // the new page is too recent to judge
    expect(recs[0].suggestion).toMatch(/can't show indexing status/);
  });
});

describe("OAuth", () => {
  const state = { organizationId: "org", websiteId: "site", userId: "user" };

  it("asks only for read-only Search Console access, offline", () => {
    const url = new URL(buildAuthorizationUrl("state-token"));
    expect(url.searchParams.get("scope")?.split(" ")).toEqual(["openid", "email", SEARCH_CONSOLE_SCOPE]);
    expect(SEARCH_CONSOLE_SCOPE).toMatch(/readonly$/);
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("state-token");
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/integrations\/google\/callback$/);
  });

  it("verifies signed state bound to the browser's nonce cookie", () => {
    const { token, nonce } = signState(state);
    expect(verifyState(token, nonce)).toMatchObject(state);
    expect(verifyState(token, "other-nonce")).toBeNull(); // different browser
    expect(verifyState(token, undefined)).toBeNull();
    const [payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), websiteId: "victim" })).toString("base64url");
    expect(verifyState(`${forged}.${sig}`, nonce)).toBeNull(); // tampered
  });

  it("rejects expired state", () => {
    const { token, nonce } = signState(state, Date.now() - 11 * 60 * 1000);
    expect(verifyState(token, nonce)).toBeNull();
  });
});

describe("Search Console client", () => {
  it("maps errors: expired access, lost permission, quota, outages", async () => {
    await expect(listSites("not-a-token")).rejects.toMatchObject({ kind: "expired", retryable: false });

    const token = "access-1";
    (google.current as unknown as { issued: Set<string> }).issued.add(token);
    await expect(querySearchAnalytics(token, "https://nope.com/", { startDate: "2026-01-01", endDate: "2026-01-02", dimensions: ["date"] })).rejects.toMatchObject({
      kind: "forbidden",
      retryable: false,
    });
    google.current.fail({ status: 429 });
    await expect(listSites(token)).rejects.toMatchObject({ kind: "quota", retryable: true });
    google.current.fail({ status: 403, body: { error: { message: "Quota exceeded for quota metric 'Queries'" } } });
    await expect(listSites(token)).rejects.toMatchObject({ kind: "quota", retryable: true });
    google.current.fail({ status: 503 });
    await expect(listSites(token)).rejects.toMatchObject({ kind: "unavailable", retryable: true });
  });

  it("requests final web data with the largest page size", async () => {
    const token = "access-1";
    (google.current as unknown as { issued: Set<string> }).issued.add(token);
    await querySearchAnalytics(token, "sc-domain:acme-site.com", { startDate: "2026-11-01", endDate: "2026-11-07", dimensions: ["date", "page"] });
    expect(google.current.analyticsRequests()[0].body).toMatchObject({ type: "web", dataState: "final", rowLimit: 25000, startRow: 0, dimensions: ["date", "page"] });
    expect(google.current.analyticsRequests()[0].url).toContain(encodeURIComponent("sc-domain:acme-site.com"));
  });
});
