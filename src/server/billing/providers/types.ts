import type { ProviderSubscriptionState } from "../subscription.service";

/**
 * A payment provider behind the billing module. The app talks only to this
 * interface, so a provider that suits the business's country (Stripe,
 * Paddle, Paystack…) can be added without touching usage or enforcement.
 *
 * Providers own payment collection and the subscription lifecycle; the app
 * stores the resulting state (via webhooks) and enforces plan limits.
 */
export interface BillingProvider {
  readonly id: string;
  /** False for "manual": plans are assigned by an operator, no checkout. */
  readonly onlinePayments: boolean;

  /** A hosted page where the customer subscribes to a plan's price. */
  createCheckoutSession(input: CheckoutInput): Promise<{ url: string }>;

  /** A hosted page where the customer manages payment methods, invoices and plan changes. */
  createPortalSession(input: { customerId: string; returnUrl: string }): Promise<{ url: string }>;

  /**
   * Verifies a webhook's signature and returns the subscription state it
   * concerns (fetched fresh from the provider, so out-of-order delivery
   * doesn't matter). Throws on an invalid signature.
   */
  parseWebhook(rawBody: string, headers: Headers): Promise<BillingWebhookEvent>;
}

export type CheckoutInput = {
  organizationId: string;
  planKey: string;
  priceId: string;
  /** Reuse the organisation's existing customer at the provider, if any. */
  customerId: string | null;
  successUrl: string;
  cancelUrl: string;
};

export type BillingWebhookEvent = {
  id: string;
  type: string;
  /** Null for events that don't change a subscription. */
  subscription: ProviderSubscriptionState | null;
};
