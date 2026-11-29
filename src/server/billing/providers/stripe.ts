import Stripe from "stripe";
import type { SubscriptionStatus } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import type { ProviderSubscriptionState } from "../subscription.service";
import type { BillingProvider, BillingWebhookEvent } from "./types";

/**
 * Stripe Billing: Checkout (subscription mode) to subscribe, the Customer
 * Portal for payment methods, invoices, plan changes and cancellation, and
 * webhooks to keep the stored subscription in sync.
 *
 * Prices are Stripe Price objects; each plan row stores its Price ID in
 * providerPriceIds.stripe. Uses the API version pinned by the stripe SDK.
 */

const STATUS: Record<Stripe.Subscription.Status, SubscriptionStatus> = {
  trialing: "TRIALING",
  active: "ACTIVE",
  past_due: "PAST_DUE",
  unpaid: "UNPAID",
  incomplete: "INCOMPLETE",
  incomplete_expired: "CANCELED",
  paused: "PAUSED",
  canceled: "CANCELED",
};

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

const date = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null);
const idOf = (value: string | { id: string } | null | undefined) => (typeof value === "string" ? value : (value?.id ?? null));

export function toSubscriptionState(sub: Stripe.Subscription, organizationIdHint: string | null = null): ProviderSubscriptionState {
  // Since API version 2025-03-31 billing periods live on subscription items.
  const item = sub.items.data[0];
  return {
    provider: "stripe",
    organizationId: sub.metadata?.organizationId || organizationIdHint,
    providerCustomerId: idOf(sub.customer)!,
    providerSubscriptionId: sub.id,
    priceId: item?.price?.id ?? null,
    status: STATUS[sub.status] ?? "INCOMPLETE",
    currentPeriodStart: date(item?.current_period_start),
    currentPeriodEnd: date(item?.current_period_end),
    trialEndsAt: date(sub.trial_end),
    cancelAtPeriodEnd: sub.cancel_at_period_end || Boolean(sub.cancel_at),
  };
}

export function createStripeBillingProvider(stripe: Stripe, webhookSecret: string): BillingProvider {
  return {
    id: "stripe",
    onlinePayments: true,

    async createCheckoutSession(input) {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        line_items: [{ price: input.priceId, quantity: 1 }],
        client_reference_id: input.organizationId,
        ...(input.customerId ? { customer: input.customerId } : {}),
        metadata: { organizationId: input.organizationId, planKey: input.planKey },
        subscription_data: { metadata: { organizationId: input.organizationId } },
        allow_promotion_codes: true,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
      });
      if (!session.url) throw new AppError("SERVICE_UNAVAILABLE", "Stripe didn't return a checkout page");
      return { url: session.url };
    },

    async createPortalSession({ customerId, returnUrl }) {
      const session = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: returnUrl });
      return { url: session.url };
    },

    async parseWebhook(rawBody, headers): Promise<BillingWebhookEvent> {
      const signature = headers.get("stripe-signature");
      if (!signature) throw new AppError("BAD_REQUEST", "Missing Stripe-Signature header");
      let event: Stripe.Event;
      try {
        event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret);
      } catch {
        throw new AppError("BAD_REQUEST", "Invalid webhook signature");
      }

      let subscriptionId: string | null = null;
      let organizationIdHint: string | null = null;
      if (event.type === "checkout.session.completed") {
        const session = event.data.object;
        if (session.mode === "subscription") {
          subscriptionId = idOf(session.subscription);
          organizationIdHint = session.client_reference_id ?? session.metadata?.organizationId ?? null;
        }
      } else if (SUBSCRIPTION_EVENTS.has(event.type)) {
        subscriptionId = (event.data.object as Stripe.Subscription).id;
      }
      if (!subscriptionId) return { id: event.id, type: event.type, subscription: null };

      // Fetch the current state rather than trusting the event payload: events can arrive out of order.
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      return { id: event.id, type: event.type, subscription: toSubscriptionState(subscription, organizationIdHint) };
    },
  };
}
