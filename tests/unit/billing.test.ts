import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { PLAN_DEFAULTS } from "@/config/plan-defaults";
import { formatPrice, reachedGenerationLimits, subscriptionAccess, usagePeriod, type SubscriptionLike } from "@/lib/billing/rules";
import { createStripeBillingProvider, toSubscriptionState } from "@/server/billing/providers/stripe";

const now = new Date("2026-11-29T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const sub = (overrides: Partial<SubscriptionLike>): SubscriptionLike => ({
  status: "ACTIVE",
  trialEndsAt: null,
  currentPeriodStart: days(-10),
  currentPeriodEnd: days(20),
  pastDueSince: null,
  cancelAtPeriodEnd: false,
  ...overrides,
});

describe("subscription access", () => {
  it("allows AI during a trial and stops it when the trial ends", () => {
    expect(subscriptionAccess(sub({ status: "TRIALING", trialEndsAt: days(3) }), now, 7)).toMatchObject({ state: "trial", canUseAi: true });
    expect(subscriptionAccess(sub({ status: "TRIALING", trialEndsAt: days(-1) }), now, 7)).toMatchObject({ state: "trial_ended", canUseAi: false });
  });

  it("keeps AI working for a grace period after a failed payment", () => {
    expect(subscriptionAccess(sub({ status: "PAST_DUE", pastDueSince: days(-6) }), now, 7)).toMatchObject({ state: "grace", canUseAi: true, message: expect.stringContaining("2026-11-30") });
    expect(subscriptionAccess(sub({ status: "PAST_DUE", pastDueSince: days(-7) }), now, 7)).toMatchObject({ state: "payment_overdue", canUseAi: false });
    expect(subscriptionAccess(sub({ status: "PAST_DUE", pastDueSince: days(-1) }), now, 0).canUseAi).toBe(false);
  });

  it("blocks AI for unpaid, incomplete, paused and canceled subscriptions", () => {
    for (const status of ["UNPAID", "INCOMPLETE", "PAUSED", "CANCELED"] as const) {
      expect(subscriptionAccess(sub({ status }), now, 7).canUseAi).toBe(false);
    }
  });

  it("mentions a scheduled cancellation", () => {
    expect(subscriptionAccess(sub({ cancelAtPeriodEnd: true }), now, 7).message).toBe("Active; cancels on 2026-12-19.");
  });
});

describe("usage period", () => {
  it("uses the subscription's period when it covers now", () => {
    expect(usagePeriod(sub({}), now)).toEqual({ start: days(-10), end: days(20), source: "subscription" });
  });

  it("falls back to the calendar month when there's no current period", () => {
    const calendar = { start: new Date("2026-11-01T00:00:00Z"), end: new Date("2026-12-01T00:00:00Z"), source: "calendar" };
    expect(usagePeriod(sub({ currentPeriodStart: days(-40), currentPeriodEnd: days(-10) }), now)).toEqual(calendar);
    expect(usagePeriod(null, now)).toEqual(calendar);
  });
});

describe("generation limits", () => {
  const limits = { maxActiveWebsites: 1, maxPagesPerPeriod: 10, maxAiCostPerPeriodUsd: 5, maxTokensPerPeriod: 1000 };

  it("reports each limit that is reached", () => {
    expect(reachedGenerationLimits({ pagesGenerated: 9, costUsd: 4.99, tokens: 999 }, limits)).toEqual([]);
    expect(reachedGenerationLimits({ pagesGenerated: 10, costUsd: 5, tokens: 1000 }, limits)).toEqual(["10 generated pages", "$5.00 of AI usage", "1,000 AI tokens"]);
  });

  it("treats null as unlimited", () => {
    expect(reachedGenerationLimits({ pagesGenerated: 1e6, costUsd: 1e6, tokens: 1e9 }, { maxActiveWebsites: null, maxPagesPerPeriod: null, maxAiCostPerPeriodUsd: null, maxTokensPerPeriod: null })).toEqual([]);
  });
});

describe("plan prices", () => {
  it("formats prices from plan data", () => {
    expect(formatPrice(1900, "usd")).toBe("$19");
    expect(formatPrice(1950, "eur")).toBe("€19.50");
  });

  it("starts from the three pricing hypotheses", () => {
    expect(PLAN_DEFAULTS.map((p) => [p.key, p.priceMonthlyCents])).toEqual([
      ["starter", 1900],
      ["growth", 5900],
      ["agency", 14900],
    ]);
  });

  it("keeps prices out of the rest of the code (only plan-defaults.ts has them)", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (name === "generated") continue;
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk(join(process.cwd(), "src"));
    const offenders = files.filter((f) => !f.endsWith(join("config", "plan-defaults.ts")) && /\b(1900|5900|14900)\b|\$(19|59|149)\b/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});

// --- Stripe adapter ----------------------------------------------------------------------

const stripeSubscription = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "sub_123",
    object: "subscription",
    customer: "cus_123",
    status: "active",
    metadata: { organizationId: "org-1" },
    trial_end: null,
    cancel_at_period_end: false,
    cancel_at: null,
    items: { data: [{ price: { id: "price_growth" }, current_period_start: 1_764_000_000, current_period_end: 1_766_592_000 }] },
    ...overrides,
  }) as unknown as Stripe.Subscription;

describe("Stripe adapter", () => {
  it("reads periods from subscription items and maps statuses", () => {
    expect(toSubscriptionState(stripeSubscription())).toEqual({
      provider: "stripe",
      organizationId: "org-1",
      providerCustomerId: "cus_123",
      providerSubscriptionId: "sub_123",
      priceId: "price_growth",
      status: "ACTIVE",
      currentPeriodStart: new Date(1_764_000_000_000),
      currentPeriodEnd: new Date(1_766_592_000_000),
      trialEndsAt: null,
      cancelAtPeriodEnd: false,
    });
    expect(toSubscriptionState(stripeSubscription({ status: "incomplete_expired" })).status).toBe("CANCELED");
    expect(toSubscriptionState(stripeSubscription({ status: "past_due", cancel_at: 1_766_592_000 }))).toMatchObject({ status: "PAST_DUE", cancelAtPeriodEnd: true });
    expect(toSubscriptionState(stripeSubscription({ metadata: {} }), "org-hint").organizationId).toBe("org-hint");
  });

  const secret = "whsec_test_secret";
  const setup = () => {
    const stripe = new Stripe("sk_test_dummy");
    const retrieve = vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(stripeSubscription({ status: "past_due" }) as never);
    const provider = createStripeBillingProvider(stripe, secret);
    const signed = (event: object, key = secret) => {
      const payload = JSON.stringify(event);
      return { payload, headers: new Headers({ "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret: key }) }) };
    };
    return { stripe, retrieve, provider, signed };
  };

  it("rejects webhooks without a valid signature", async () => {
    const { provider, signed } = setup();
    const event = { id: "evt_1", type: "customer.subscription.updated", data: { object: { id: "sub_123" } } };
    await expect(provider.parseWebhook(JSON.stringify(event), new Headers())).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const forged = signed(event, "whsec_wrong");
    await expect(provider.parseWebhook(forged.payload, forged.headers)).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Invalid webhook signature" });
    const ok = signed(event);
    await expect(provider.parseWebhook(ok.payload.replace("sub_123", "sub_999"), ok.headers)).rejects.toMatchObject({ code: "BAD_REQUEST" }); // tampered body
  });

  it("fetches the current subscription instead of trusting the event payload", async () => {
    const { provider, signed, retrieve } = setup();
    const { payload, headers } = signed({ id: "evt_2", type: "customer.subscription.updated", data: { object: { id: "sub_123", status: "active" } } });
    const event = await provider.parseWebhook(payload, headers);
    expect(retrieve).toHaveBeenCalledWith("sub_123");
    expect(event).toMatchObject({ id: "evt_2", subscription: { status: "PAST_DUE", priceId: "price_growth" } });
  });

  it("links a completed checkout to the organisation that started it", async () => {
    const { provider, signed, retrieve } = setup();
    retrieve.mockResolvedValue(stripeSubscription({ metadata: {} }) as never);
    const { payload, headers } = signed({
      id: "evt_3",
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", mode: "subscription", subscription: "sub_123", client_reference_id: "org-42", metadata: {} } },
    });
    expect((await provider.parseWebhook(payload, headers)).subscription).toMatchObject({ organizationId: "org-42", providerSubscriptionId: "sub_123" });
  });

  it("ignores events that don't concern subscriptions", async () => {
    const { provider, signed, retrieve } = setup();
    const { payload, headers } = signed({ id: "evt_4", type: "invoice.paid", data: { object: { id: "in_1" } } });
    expect(await provider.parseWebhook(payload, headers)).toEqual({ id: "evt_4", type: "invoice.paid", subscription: null });
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("creates subscription checkouts tagged with the organisation", async () => {
    const { stripe, provider } = setup();
    const create = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue({ url: "https://checkout.stripe.com/c/1" } as never);
    await expect(
      provider.createCheckoutSession({ organizationId: "org-1", planKey: "growth", priceId: "price_growth", customerId: null, successUrl: "https://app/s", cancelUrl: "https://app/c" }),
    ).resolves.toEqual({ url: "https://checkout.stripe.com/c/1" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        line_items: [{ price: "price_growth", quantity: 1 }],
        client_reference_id: "org-1",
        subscription_data: { metadata: { organizationId: "org-1" } },
      }),
    );
    expect(create.mock.calls[0][0]).not.toHaveProperty("customer");
  });
});
