import Stripe from "stripe";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribe } from "../helpers/billing";
import { db, resetDatabase } from "../helpers/db";
import { createLinkedOrganization, resetIdentity } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { resetServerEnvCache } = await import("@/lib/env");
const { getSubscription, setSubscriptionManually } = await import("@/server/billing/subscription.service");
const { syncPlanDefaults, listPublicPlans } = await import("@/server/billing/plans.service");
const { assertCanGenerate } = await import("@/server/billing/entitlements.service");
const { getUsageSummary, getUsageBreakdown, recordAiUsage, recordPageGenerated, recordPagePublished, getMyOrganizationUsage } = await import("@/server/usage/usage.service");
const { startCheckout, openBillingPortal, handleBillingWebhook, getBillingOverview } = await import("@/server/billing/billing.service");
const { setBillingProviderForTesting } = await import("@/server/billing/providers");
const { createStripeBillingProvider } = await import("@/server/billing/providers/stripe");
const { createWebsite, setWebsiteStatus } = await import("@/server/websites/website.service");
const { POST: webhookRoute } = await import("@/app/api/webhooks/billing/route");

import type { BillingProvider } from "@/server/billing/providers/types";
import type { ProviderSubscriptionState } from "@/server/billing/subscription.service";

const DAY = 86_400_000;
const USAGE = { inputTokens: 1000, outputTokens: 500, cachedInputTokens: 0, reasoningTokens: 0, totalTokens: 1500 };

const site = (n: number) => ({ name: `Site ${n}`, url: `site-${n}.example.com`, platform: "WORDPRESS", language: "en", country: "us" });

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
  setBillingProviderForTesting(null);
});

afterEach(() => {
  delete process.env.BILLING_TRIAL_DAYS;
  delete process.env.BILLING_DEFAULT_PLAN;
  resetServerEnvCache();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("plans", () => {
  it("seeds the default plans without overwriting edits, unless asked", async () => {
    expect(await syncPlanDefaults()).toMatchObject({ created: ["starter", "growth", "agency"] });
    await db.plan.update({ where: { key: "growth" }, data: { priceMonthlyCents: 6900, maxPagesPerPeriod: 60 } });

    expect(await syncPlanDefaults()).toMatchObject({ created: [], unchanged: ["starter", "growth", "agency"] });
    expect(await db.plan.findUnique({ where: { key: "growth" } })).toMatchObject({ priceMonthlyCents: 6900, maxPagesPerPeriod: 60 });

    await syncPlanDefaults({ prices: { stripe: { growth: "price_g" } } });
    expect(await db.plan.findUnique({ where: { key: "growth" } })).toMatchObject({ priceMonthlyCents: 6900, providerPriceIds: { stripe: "price_g" } });

    await syncPlanDefaults({ overwrite: true });
    expect(await db.plan.findUnique({ where: { key: "growth" } })).toMatchObject({ priceMonthlyCents: 5900, maxPagesPerPeriod: 50, providerPriceIds: { stripe: "price_g" } });
  });

  it("shows prices and limits from the database, so they can change without a deploy", async () => {
    await syncPlanDefaults();
    await db.plan.update({ where: { key: "starter" }, data: { priceMonthlyCents: 2400 } });
    await db.plan.update({ where: { key: "agency" }, data: { active: false } });
    const plans = await listPublicPlans();
    expect(plans.map((p) => [p.key, p.priceMonthlyCents])).toEqual([
      ["starter", 2400],
      ["growth", 5900],
    ]);
  });
});

describe("subscriptions", () => {
  it("starts new organisations on a trial of the default plan, once", async () => {
    process.env.BILLING_TRIAL_DAYS = "10";
    resetServerEnvCache();
    const org = await createLinkedOrganization();
    const now = new Date();
    const subs = await Promise.all([getSubscription(org.id, now), getSubscription(org.id, now), getSubscription(org.id, now)]);
    expect(new Set(subs.map((s) => s.id)).size).toBe(1);
    expect(subs[0]).toMatchObject({ planKey: "starter", status: "TRIALING", provider: "manual", plan: { name: "Starter", maxActiveWebsites: 1 } });
    expect(subs[0].trialEndsAt!.getTime() - now.getTime()).toBe(10 * DAY);
    expect(await db.subscription.count()).toBe(1);
  });

  it("lets an operator set a plan by hand (manual billing)", async () => {
    const org = await createLinkedOrganization();
    await syncPlanDefaults();
    await setSubscriptionManually(org.id, { planKey: "agency", status: "ACTIVE", periodDays: 30 });
    expect(await getSubscription(org.id)).toMatchObject({ planKey: "agency", status: "ACTIVE", plan: { maxActiveWebsites: 20 } });
    await expect(setSubscriptionManually(org.id, { planKey: "nope", status: "ACTIVE" })).rejects.toMatchObject({ status: 404 });
  });
});

describe("usage ledger and summaries", () => {
  it("records each AI call, page and publish once, however often it's retried", async () => {
    const t = await setupSeoTenant();
    await subscribe(t.org.id);
    const attribution = { organizationId: t.org.id, clientWorkspaceId: t.workspace.id };
    for (let i = 0; i < 2; i++) {
      await recordAiUsage({ ...attribution, model: "gpt-5.5", usage: USAGE, idempotencyKey: "run-1:call-0", purpose: "page_generation" });
      await recordPageGenerated({ ...attribution, pageId: "p1", idempotencyKey: "run-1:page" });
      await recordPagePublished({ ...attribution, pageId: "p1", pageVersionId: "v1" });
    }
    await recordAiUsage({ ...attribution, model: "unknown-model", usage: USAGE, idempotencyKey: "run-2:call-0", purpose: "page_generation" });
    await recordPagePublished({ ...attribution, pageId: "p1", pageVersionId: "v2" }); // a new version counts again

    const { totals } = await getUsageSummary(t.org.id);
    expect(totals).toMatchObject({ aiRequests: 2, inputTokens: 2000, outputTokens: 1000, tokens: 3000, pagesGenerated: 1, pagesPublished: 2 });
    // gpt-5.5: 1000 × $5/M + 500 × $30/M; the unknown model has no price, so no cost.
    expect(totals.costUsd).toBeCloseTo(0.02, 6);
  });

  it("counts only the current period, and the organisation's own usage", async () => {
    const t = await setupSeoTenant();
    const other = await setupSeoTenant("Other");
    const now = new Date();
    await subscribe(t.org.id, { now });
    await subscribe(other.org.id, { now });
    const row = (organizationId: string, key: string, occurredAt: Date) => ({ organizationId, meter: "PAGE_GENERATED" as const, quantity: 1, idempotencyKey: key, occurredAt });
    await db.usageLedger.createMany({
      data: [row(t.org.id, "a", new Date(now.getTime() - DAY)), row(t.org.id, "old", new Date(now.getTime() - 11 * DAY)), row(other.org.id, "b", now)],
    });
    await db.workflowRun.createMany({
      data: [
        { organizationId: t.org.id, type: "CONTENT_GENERATION", status: "FAILED" },
        { organizationId: t.org.id, type: "CONTENT_GENERATION", status: "SUCCEEDED" },
        { organizationId: t.org.id, type: "PAGE_PUBLISH" },
      ],
    });

    const summary = await getUsageSummary(t.org.id, now);
    expect(summary.totals).toMatchObject({ pagesGenerated: 1, generationRequests: 2 });
    expect(summary).toMatchObject({ activeWebsites: 1, members: 4, plan: { key: "test" }, period: { source: "subscription" } });
  });

  it("breaks usage down by client and by day", async () => {
    const t = await setupSeoTenant();
    const now = new Date();
    await subscribe(t.org.id, { now });
    await recordAiUsage({ organizationId: t.org.id, clientWorkspaceId: t.workspace.id, model: "gpt-5.5", usage: USAGE, idempotencyKey: "k1", purpose: "x" });
    await recordPageGenerated({ organizationId: t.org.id, pageId: "p", idempotencyKey: "k2" }); // not attributed to a client

    const sub = await getSubscription(t.org.id);
    const { byWorkspace, daily } = await getUsageBreakdown(t.org.id, { start: sub.currentPeriodStart!, end: sub.currentPeriodEnd! }, now);
    expect(byWorkspace).toEqual([
      { workspaceId: t.workspace.id, name: "Agency Client", aiRequests: 1, tokens: 1500, costUsd: 0.02, pagesGenerated: 0, pagesPublished: 0 },
      { workspaceId: null, name: "Not attributed", aiRequests: 0, tokens: 0, costUsd: 0, pagesGenerated: 1, pagesPublished: 0 },
    ]);
    expect(daily).toHaveLength(11); // ten days back through today, zero-filled
    expect(daily.at(-1)).toEqual({ date: now.toISOString().slice(0, 10), aiRequests: 1, costUsd: 0.02, pagesGenerated: 1 });
  });

  it("is visible to every member; the billing page only to owners", async () => {
    const t = await setupSeoTenant();
    await expect(getMyOrganizationUsage(t.viewer.ctx)).resolves.toMatchObject({ plan: { key: "starter" } });
    await expect(getBillingOverview(t.admin.ctx)).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(getBillingOverview(t.owner.ctx)).resolves.toMatchObject({ provider: { id: "manual", onlinePayments: false }, plans: expect.arrayContaining([expect.objectContaining({ key: "growth", purchasable: false })]) });
  });
});

describe("usage enforcement", () => {
  it("blocks generation when a plan limit is reached", async () => {
    const t = await setupSeoTenant();
    await subscribe(t.org.id, { maxTokensPerPeriod: 1500 });
    await expect(assertCanGenerate(t.org.id)).resolves.toBeTruthy();
    await recordAiUsage({ organizationId: t.org.id, model: "gpt-5.5", usage: USAGE, idempotencyKey: "k", purpose: "x" });
    await expect(assertCanGenerate(t.org.id)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED", status: 429, message: expect.stringContaining("1,500 AI tokens") });

    // Raising the limit in the database takes effect at once.
    await db.plan.update({ where: { key: "test" }, data: { maxTokensPerPeriod: null } });
    await expect(assertCanGenerate(t.org.id)).resolves.toBeTruthy();
  });

  it("blocks generation when the subscription doesn't allow it", async () => {
    const t = await setupSeoTenant();
    const now = new Date();
    const cases = [
      [{ status: "TRIALING", trialEndsAt: new Date(now.getTime() + DAY) }, true],
      [{ status: "TRIALING", trialEndsAt: new Date(now.getTime() - DAY) }, false],
      [{ status: "PAST_DUE", pastDueSince: new Date(now.getTime() - 2 * DAY) }, true], // grace period (7 days)
      [{ status: "PAST_DUE", pastDueSince: new Date(now.getTime() - 8 * DAY) }, false],
      [{ status: "UNPAID" }, false],
      [{ status: "CANCELED" }, false],
    ] as const;
    for (const [state, allowed] of cases) {
      await subscribe(t.org.id, state);
      if (allowed) await expect(assertCanGenerate(t.org.id, now), state.status).resolves.toBeTruthy();
      else await expect(assertCanGenerate(t.org.id, now), state.status).rejects.toMatchObject({ code: "PAYMENT_REQUIRED", status: 402 });
    }
  });

  it("caps active websites; pausing or archiving one frees a slot", async () => {
    const t = await setupSeoTenant(); // one website
    await subscribe(t.org.id, { maxActiveWebsites: 2 });
    const second = await createWebsite(t.admin.ctx, t.workspace.id, site(2));
    await expect(createWebsite(t.admin.ctx, t.workspace.id, site(3))).rejects.toMatchObject({ code: "QUOTA_EXCEEDED", message: expect.stringContaining("2 active websites") });

    await setWebsiteStatus(t.admin.ctx, second.id, "ARCHIVED");
    const third = await createWebsite(t.admin.ctx, t.workspace.id, site(3));
    // Reactivating would exceed the limit again.
    await expect(setWebsiteStatus(t.admin.ctx, second.id, "ACTIVE")).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    await setWebsiteStatus(t.admin.ctx, third.id, "PAUSED");
    await expect(setWebsiteStatus(t.admin.ctx, second.id, "ACTIVE")).resolves.toMatchObject({ status: "ACTIVE" });
    expect(await db.auditEvent.count({ where: { action: "website.status_changed" } })).toBe(3);
  });

  it("can't be raced past the website limit", async () => {
    const t = await setupSeoTenant();
    await subscribe(t.org.id, { maxActiveWebsites: 2 });
    const results = await Promise.allSettled([3, 4, 5, 6].map((n) => createWebsite(t.admin.ctx, t.workspace.id, site(n))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.website.count({ where: { organizationId: t.org.id, status: "ACTIVE" } })).toBe(2);
  });

  it("only lets admins change a website's status", async () => {
    const t = await setupSeoTenant();
    await expect(setWebsiteStatus(t.editor.ctx, t.website.id, "PAUSED")).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(setWebsiteStatus(t.admin.ctx, t.website.id, "DELETED")).rejects.toThrow();
  });
});

describe("checkout and portal", () => {
  function fakeProvider() {
    const calls: { checkout: unknown[]; portal: unknown[] } = { checkout: [], portal: [] };
    const provider: BillingProvider = {
      id: "stripe",
      onlinePayments: true,
      createCheckoutSession: async (input) => (calls.checkout.push(input), { url: "https://pay.example/checkout" }),
      createPortalSession: async (input) => (calls.portal.push(input), { url: "https://pay.example/portal" }),
      parseWebhook: async () => ({ id: "x", type: "x", subscription: null }),
    };
    return { provider, calls };
  }

  it("is for owners only", async () => {
    const t = await setupSeoTenant();
    await expect(startCheckout(t.admin.ctx, "growth")).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(openBillingPortal(t.editor.ctx)).rejects.toMatchObject({ name: "ForbiddenError" });
  });

  it("explains that online payment isn't available with manual billing", async () => {
    const t = await setupSeoTenant();
    await expect(startCheckout(t.owner.ctx, "growth")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("opens the provider's checkout for a plan's configured price", async () => {
    const t = await setupSeoTenant();
    const { provider, calls } = fakeProvider();
    setBillingProviderForTesting(provider);
    await syncPlanDefaults({ prices: { stripe: { growth: "price_g" } } });

    await expect(startCheckout(t.owner.ctx, "starter")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("can't be bought online") });
    await expect(startCheckout(t.owner.ctx, "growth")).resolves.toEqual({ url: "https://pay.example/checkout" });
    expect(calls.checkout[0]).toMatchObject({ organizationId: t.org.id, planKey: "growth", priceId: "price_g", customerId: null, successUrl: expect.stringContaining("/dashboard/settings/billing?checkout=success") });
    await expect(startCheckout(t.owner.ctx, "nope")).rejects.toMatchObject({ status: 404 });
  });

  it("sends existing subscribers to the portal instead of a second checkout", async () => {
    const t = await setupSeoTenant();
    const { provider, calls } = fakeProvider();
    setBillingProviderForTesting(provider);
    await syncPlanDefaults({ prices: { stripe: { growth: "price_g", agency: "price_a" } } });
    await expect(openBillingPortal(t.owner.ctx)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" }); // no customer yet

    await db.subscription.update({ where: { organizationId: t.org.id }, data: { provider: "stripe", providerCustomerId: "cus_1", providerSubscriptionId: "sub_1", status: "ACTIVE", planKey: "growth" } });
    await expect(startCheckout(t.owner.ctx, "agency")).rejects.toMatchObject({ name: "ConflictError" });
    await expect(openBillingPortal(t.owner.ctx)).resolves.toEqual({ url: "https://pay.example/portal" });
    expect(calls.portal[0]).toMatchObject({ customerId: "cus_1", returnUrl: expect.stringContaining("/dashboard/settings/billing") });

    // After cancelling, they can check out again (reusing their customer).
    await db.subscription.update({ where: { organizationId: t.org.id }, data: { status: "CANCELED" } });
    await startCheckout(t.owner.ctx, "agency");
    expect(calls.checkout[0]).toMatchObject({ customerId: "cus_1" });
  });
});

describe("billing webhooks", () => {
  const state = (overrides: Partial<ProviderSubscriptionState>): ProviderSubscriptionState => ({
    provider: "stripe",
    organizationId: null,
    providerCustomerId: "cus_1",
    providerSubscriptionId: "sub_1",
    priceId: "price_g",
    status: "ACTIVE",
    currentPeriodStart: new Date("2026-11-20T00:00:00Z"),
    currentPeriodEnd: new Date("2026-12-20T00:00:00Z"),
    trialEndsAt: null,
    cancelAtPeriodEnd: false,
    ...overrides,
  });

  function queue(events: { id: string; subscription: ProviderSubscriptionState | null }[]) {
    setBillingProviderForTesting({
      id: "stripe",
      onlinePayments: true,
      createCheckoutSession: async () => ({ url: "" }),
      createPortalSession: async () => ({ url: "" }),
      parseWebhook: async () => ({ type: "customer.subscription.updated", ...events.shift()! }),
    });
  }

  it("applies subscription changes from the provider, once per event", async () => {
    const t = await setupSeoTenant();
    await syncPlanDefaults({ prices: { stripe: { growth: "price_g", agency: "price_a" } } });
    const fail = new Date();
    queue([
      { id: "evt_1", subscription: state({ organizationId: t.org.id }) },
      { id: "evt_1", subscription: state({ organizationId: t.org.id, status: "CANCELED" }) }, // redelivery
      { id: "evt_2", subscription: state({ status: "PAST_DUE", priceId: "price_a" }) }, // matched by subscription ID
      { id: "evt_3", subscription: state({ status: "PAST_DUE", priceId: "price_a" }) },
      { id: "evt_4", subscription: state({ status: "ACTIVE", priceId: "price_a" }) },
    ]);

    await expect(handleBillingWebhook("{}", new Headers())).resolves.toEqual({ status: "applied" });
    expect(await getSubscription(t.org.id)).toMatchObject({ planKey: "growth", status: "ACTIVE", provider: "stripe", providerCustomerId: "cus_1", currentPeriodEnd: new Date("2026-12-20T00:00:00Z") });

    await expect(handleBillingWebhook("{}", new Headers())).resolves.toEqual({ status: "duplicate" });
    expect((await getSubscription(t.org.id)).status).toBe("ACTIVE");

    await handleBillingWebhook("{}", new Headers());
    const pastDue = await getSubscription(t.org.id);
    expect(pastDue).toMatchObject({ planKey: "agency", status: "PAST_DUE" });
    expect(pastDue.pastDueSince!.getTime()).toBeGreaterThanOrEqual(fail.getTime());

    await handleBillingWebhook("{}", new Headers()); // still past due: the grace period keeps its start
    expect((await getSubscription(t.org.id)).pastDueSince).toEqual(pastDue.pastDueSince);

    await handleBillingWebhook("{}", new Headers());
    expect(await getSubscription(t.org.id)).toMatchObject({ status: "ACTIVE", pastDueSince: null });

    expect(await db.billingEvent.count({ where: { organizationId: t.org.id } })).toBe(4);
    const audits = await db.auditEvent.findMany({ where: { action: "billing.subscription_changed" }, orderBy: { createdAt: "asc" } });
    expect(audits.map((a) => (a.metadata as { to: { status: string } }).to.status)).toEqual(["ACTIVE", "PAST_DUE", "ACTIVE"]);
  });

  it("ignores events it can't match to an organisation, and non-subscription events", async () => {
    queue([
      { id: "evt_a", subscription: state({ organizationId: null, providerSubscriptionId: "sub_unknown" }) },
      { id: "evt_b", subscription: state({ organizationId: "00000000-0000-7000-8000-000000000000" }) },
      { id: "evt_c", subscription: null },
    ]);
    for (let i = 0; i < 3; i++) await expect(handleBillingWebhook("{}", new Headers())).resolves.toEqual({ status: "ignored" });
    expect(await db.subscription.count()).toBe(0);
  });

  it("verifies Stripe signatures end to end through the webhook route", async () => {
    const t = await setupSeoTenant();
    await syncPlanDefaults({ prices: { stripe: { growth: "price_g" } } });
    const stripe = new Stripe("sk_test_dummy");
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue({
      id: "sub_9",
      customer: "cus_9",
      status: "active",
      metadata: { organizationId: t.org.id },
      trial_end: null,
      cancel_at_period_end: false,
      cancel_at: null,
      items: { data: [{ price: { id: "price_g" }, current_period_start: 1_764_000_000, current_period_end: 1_766_592_000 }] },
    } as never);
    setBillingProviderForTesting(createStripeBillingProvider(stripe, "whsec_x"));

    const payload = JSON.stringify({ id: "evt_s1", type: "customer.subscription.created", data: { object: { id: "sub_9" } } });
    const request = (signature: string) => new Request("http://localhost/api/webhooks/billing", { method: "POST", body: payload, headers: { "stripe-signature": signature } });

    const bad = await webhookRoute(request("t=1,v1=deadbeef"));
    expect(bad.status).toBe(400);
    expect(await db.subscription.findUnique({ where: { organizationId: t.org.id } })).toMatchObject({ provider: "manual" }); // the trial from setup, unchanged

    const ok = await webhookRoute(request(stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_x" })));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ received: true, status: "applied" });
    expect(await getSubscription(t.org.id)).toMatchObject({ provider: "stripe", planKey: "growth", status: "ACTIVE", providerSubscriptionId: "sub_9" });
  });

  it("rejects webhooks when no payment provider is configured", async () => {
    const res = await webhookRoute(new Request("http://localhost/api/webhooks/billing", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });
});
