import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { resetIdentity } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { hitRateLimit, enforceRateLimit } = await import("@/server/security/rate-limit");
const { importKeywords } = await import("@/server/keywords/keyword.service");
const { toErrorResponse } = await import("@/lib/api");
const { getHealthReport } = await import("@/server/health/health.service");
const { RATE_LIMITS } = await import("@/config/rate-limits");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("rate limiting", () => {
  it("counts hits in fixed windows", async () => {
    const t0 = new Date("2026-11-29T10:00:05Z");
    expect(await hitRateLimit("k", 2, 60, t0)).toMatchObject({ allowed: true, count: 1, resetAt: new Date("2026-11-29T10:01:00Z") });
    expect(await hitRateLimit("k", 2, 60, t0)).toMatchObject({ allowed: true, count: 2 });
    expect(await hitRateLimit("k", 2, 60, t0)).toMatchObject({ allowed: false, count: 3 });
    expect(await hitRateLimit("other", 2, 60, t0)).toMatchObject({ allowed: true, count: 1 }); // separate key
    expect(await hitRateLimit("k", 2, 60, new Date("2026-11-29T10:01:00Z"))).toMatchObject({ allowed: true, count: 1 }); // next window
  });

  it("is atomic under concurrency", async () => {
    const now = new Date();
    const results = await Promise.all(Array.from({ length: 20 }, () => hitRateLimit("burst", 5, 60, now)));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("limits per user or per organisation, as configured", async () => {
    const t = await setupSeoTenant();
    const other = await setupSeoTenant("Other");
    const now = new Date();
    const orgLimit = RATE_LIMITS["wordpress.connect"].limit;
    for (let i = 0; i < orgLimit; i++) await enforceRateLimit(i % 2 ? t.admin.ctx : t.owner.ctx, "wordpress.connect", now);
    // Organisation-wide: a different member of the same organisation is limited too…
    await expect(enforceRateLimit(t.editor.ctx, "wordpress.connect", now)).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429, details: { limit: "wordpress.connect" } });
    // …but another organisation isn't.
    await expect(enforceRateLimit(other.admin.ctx, "wordpress.connect", now)).resolves.toBeUndefined();

    const userLimit = RATE_LIMITS["keywords.import"].limit;
    for (let i = 0; i < userLimit; i++) await enforceRateLimit(t.editor.ctx, "keywords.import", now);
    await expect(enforceRateLimit(t.editor.ctx, "keywords.import", now)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(enforceRateLimit(t.admin.ctx, "keywords.import", now)).resolves.toBeUndefined(); // per user
  });

  it("is enforced by the services, with Retry-After on API responses", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const t = await setupSeoTenant();
    for (let i = 0; i < RATE_LIMITS["keywords.import"].limit; i++) {
      await importKeywords(t.editor.ctx, t.website.id, { rows: [{ term: `term ${i}` }] });
    }
    const error = await importKeywords(t.editor.ctx, t.website.id, { rows: [{ term: "one more" }] }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "RATE_LIMITED", message: expect.stringMatching(/Try again in \d+ (seconds|minutes)/) });
    expect(await db.keyword.count({ where: { term: "one more" } })).toBe(0);

    const response = toErrorResponse(error);
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});

describe("health check", () => {
  it("reports the database as healthy and skips the config check outside production", async () => {
    const report = await getHealthReport();
    expect(report).toMatchObject({ status: "ok", checks: { database: { status: "ok" }, config: { status: "ok" } } });
  });

  it("reports production configuration errors as counts only", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("INNGEST_SIGNING_KEY", "");
    const report = await getHealthReport();
    expect(report.status).toBe("error");
    expect(report.checks.config).toMatchObject({ status: "error", message: expect.stringMatching(/^\d+ configuration error\(s\)/) });
    expect(JSON.stringify(report)).not.toMatch(/INNGEST|CLERK|DATABASE_URL/);
  });
});
