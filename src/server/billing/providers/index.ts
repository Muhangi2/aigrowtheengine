import "server-only";
import Stripe from "stripe";
import { getServerEnv } from "@/lib/env";
import { manualBillingProvider } from "./manual";
import { createStripeBillingProvider } from "./stripe";
import type { BillingProvider } from "./types";

export type { BillingProvider } from "./types";

let override: BillingProvider | null = null;
let cachedStripe: { key: string; provider: BillingProvider } | null = null;

/** For tests. */
export function setBillingProviderForTesting(provider: BillingProvider | null) {
  override = provider;
}

/** The provider selected by BILLING_PROVIDER (default "manual"). */
export function getBillingProvider(): BillingProvider {
  if (override) return override;
  const env = getServerEnv();
  if (env.BILLING_PROVIDER === "manual") return manualBillingProvider;

  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
    throw new Error("BILLING_PROVIDER=stripe needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET");
  }
  const cacheKey = `${env.STRIPE_SECRET_KEY}\u0000${env.STRIPE_WEBHOOK_SECRET}`;
  if (cachedStripe?.key !== cacheKey) {
    const stripe = new Stripe(env.STRIPE_SECRET_KEY, { appInfo: { name: "AI Growth Engine" }, maxNetworkRetries: 2 });
    cachedStripe = { key: cacheKey, provider: createStripeBillingProvider(stripe, env.STRIPE_WEBHOOK_SECRET) };
  }
  return cachedStripe.provider;
}
