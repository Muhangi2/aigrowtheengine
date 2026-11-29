import { afterEach, describe, expect, it, vi } from "vitest";
import { checkProductionConfig, summarizeIssues } from "@/lib/production-config";

const { reportError } = await import("@/lib/monitoring");
const { assertPublicUrl } = await import("@/server/wordpress/url-safety");

const KEY = Buffer.alloc(32, 7).toString("base64");
const good = {
  DATABASE_URL: "postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/app?sslmode=require",
  NEXT_PUBLIC_APP_URL: "https://app.example.com",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_x",
  CLERK_SECRET_KEY: "sk_live_x",
  CLERK_WEBHOOK_SIGNING_SECRET: "whsec_x",
  INNGEST_EVENT_KEY: "evt",
  INNGEST_SIGNING_KEY: "signkey-prod-x",
  CREDENTIALS_ENCRYPTION_KEY: KEY,
  OPENAI_API_KEY: "sk-x",
  GOOGLE_OAUTH_CLIENT_ID: "id",
  GOOGLE_OAUTH_CLIENT_SECRET: "secret",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("production configuration", () => {
  it("accepts a complete production environment", () => {
    expect(checkProductionConfig(good)).toEqual([]);
  });

  it("reports missing secrets and unsafe settings as errors", () => {
    const issues = checkProductionConfig({
      ...good,
      CLERK_WEBHOOK_SIGNING_SECRET: "",
      INNGEST_SIGNING_KEY: undefined,
      INNGEST_DEV: "1",
      CREDENTIALS_ENCRYPTION_KEY: "too-short",
      WORDPRESS_ALLOW_PRIVATE_HOSTS: "true",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      DATABASE_URL: "postgresql://aige:aige@localhost:5434/aigrowthengine",
      GOOGLE_OAUTH_CLIENT_SECRET: "",
    });
    expect(issues.filter((i) => i.severity === "error").map((i) => i.variable).sort()).toEqual(
      [
        "CLERK_WEBHOOK_SIGNING_SECRET",
        "CREDENTIALS_ENCRYPTION_KEY",
        "DATABASE_URL",
        "GOOGLE_OAUTH_CLIENT_ID",
        "INNGEST_DEV",
        "INNGEST_SIGNING_KEY",
        "NEXT_PUBLIC_APP_URL",
        "WORDPRESS_ALLOW_PRIVATE_HOSTS",
      ].sort(),
    );
  });

  it("warns about test keys, missing TLS, missing optional integrations and skipped approval", () => {
    const issues = checkProductionConfig({
      ...good,
      CLERK_SECRET_KEY: "sk_test_x",
      DATABASE_URL: "postgresql://u:p@db.example.com/app",
      OPENAI_API_KEY: "",
      GOOGLE_OAUTH_CLIENT_ID: "",
      GOOGLE_OAUTH_CLIENT_SECRET: "",
      REQUIRE_HUMAN_APPROVAL: "false",
    });
    expect(summarizeIssues(issues)).toEqual({ errors: 0, warnings: 5 });
  });

  it("requires Stripe keys only when Stripe is the billing provider", () => {
    expect(checkProductionConfig({ ...good, BILLING_PROVIDER: "manual" })).toEqual([]);
    expect(checkProductionConfig({ ...good, BILLING_PROVIDER: "stripe" }).map((i) => i.variable)).toEqual(["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]);
  });

  it("never includes values in its reports", () => {
    const issues = checkProductionConfig({ ...good, CREDENTIALS_ENCRYPTION_KEY: "my-secret-value", CLERK_SECRET_KEY: "sk_test_secret" });
    expect(JSON.stringify(issues)).not.toMatch(/my-secret-value|sk_test_secret/);
  });
});

describe("WordPress private hosts in production", () => {
  it("ignores the development-only private-host switch in production", async () => {
    vi.stubEnv("WORDPRESS_ALLOW_PRIVATE_HOSTS", "true");
    await expect(assertPublicUrl("http://localhost:8080/wp-json")).resolves.toBeInstanceOf(URL); // development
    vi.stubEnv("NODE_ENV", "production");
    await expect(assertPublicUrl("http://localhost:8080/wp-json")).rejects.toThrow(/https/);
    await expect(assertPublicUrl("https://localhost/wp-json")).rejects.toThrow(/reachable/);
  });
});

describe("error reporting", () => {
  it("logs one structured line with a fingerprint that groups similar errors", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await reportError(new Error("Page 0190a1b2-c3d4-7e5f-8a9b-0123456789ab failed after 3 tries"), { source: "workflow" });
    await reportError(new Error("Page 0190ffff-c3d4-7e5f-8a9b-0123456789ab failed after 5 tries"), { source: "workflow" });
    const fingerprints = log.mock.calls.map((c) => String(c[1] && (c[1] as { fingerprint: string }).fingerprint));
    expect(fingerprints[0]).toBe("workflow:Error:Page :id failed after :n tries");
    expect(fingerprints[1]).toBe(fingerprints[0]);
  });

  it("sends alerts only in production, without request details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ERROR_ALERT_WEBHOOK_URL", "https://hooks.example.com/alert");

    await reportError(new Error("boom"), { source: "api" });
    expect(fetchMock).not.toHaveBeenCalled(); // not production

    vi.stubEnv("NODE_ENV", "production");
    await reportError(new Error("boom"), { source: "request", method: "POST", route: "/api/x", organizationId: "org-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ text: expect.stringContaining("Error: boom [request POST /api/x]"), organizationId: "org-1" });
    // Only these fields, ever: no headers, cookies, bodies or stack traces.
    for (const key of Object.keys(body)) expect(["fingerprint", "organizationId", "text", "workflowRunId"]).toContain(key);
  });

  it("never fails the caller when the alert can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("network down"))));
    vi.stubEnv("ERROR_ALERT_WEBHOOK_URL", "https://hooks.example.com/alert");
    vi.stubEnv("NODE_ENV", "production");
    await expect(reportError(new Error("boom"), { source: "api" })).resolves.toBeUndefined();
  });
});
