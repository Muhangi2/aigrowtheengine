import "server-only";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { usagePeriod } from "@/lib/billing/rules";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { recordAuditEvent, recordSystemAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { getUsageBreakdown, getUsageSummary } from "@/server/usage/usage.service";
import { listPublicPlans } from "./plans.service";
import { getBillingProvider } from "./providers";
import { applyProviderSubscription, getSubscription } from "./subscription.service";

/**
 * Billing actions for organisation owners (billing:manage), and webhook
 * processing. Payment pages are hosted by the provider; card details never
 * reach this app.
 */

const billingUrl = (query = "") => `${getServerEnv().NEXT_PUBLIC_APP_URL}/dashboard/settings/billing${query}`;

/** Live subscriptions are changed in the provider's portal, not by a second checkout. */
const LIVE = new Set(["TRIALING", "ACTIVE", "PAST_DUE", "UNPAID", "PAUSED", "INCOMPLETE"]);

export async function getBillingOverview(ctx: AuthContext, now = new Date()) {
  authorize(ctx, "billing:manage");
  const summary = await getUsageSummary(ctx.organizationId, now);
  const sub = await getSubscription(ctx.organizationId, now);
  const [breakdown, plans] = await Promise.all([getUsageBreakdown(ctx.organizationId, usagePeriod(sub, now), now), listPublicPlans()]);
  const provider = getBillingProvider();
  return {
    summary,
    breakdown,
    provider: { id: provider.id, onlinePayments: provider.onlinePayments },
    canOpenPortal: provider.onlinePayments && sub.provider === provider.id && Boolean(sub.providerCustomerId),
    hasLiveProviderSubscription: sub.provider === provider.id && Boolean(sub.providerSubscriptionId) && LIVE.has(sub.status),
    plans: plans.map((p) => ({
      key: p.key,
      name: p.name,
      description: p.description,
      priceMonthlyCents: p.priceMonthlyCents,
      currency: p.currency,
      maxActiveWebsites: p.maxActiveWebsites,
      maxPagesPerPeriod: p.maxPagesPerPeriod,
      maxAiCostPerPeriodUsd: p.maxAiCostPerPeriodUsd,
      maxTokensPerPeriod: p.maxTokensPerPeriod,
      purchasable: provider.onlinePayments && Boolean(p.providerPriceIds[provider.id]),
    })),
  };
}

export async function startCheckout(ctx: AuthContext, planKey: string) {
  authorize(ctx, "billing:manage");
  await enforceRateLimit(ctx, "billing.session");
  const provider = getBillingProvider();
  if (!provider.onlinePayments) {
    throw new AppError("SERVICE_UNAVAILABLE", "Online payment isn't available yet. Contact us to change your plan.");
  }
  const plan = (await listPublicPlans()).find((p) => p.key === planKey);
  if (!plan) throw new NotFoundError("Plan");
  const priceId = plan.providerPriceIds[provider.id];
  if (!priceId) throw new AppError("SERVICE_UNAVAILABLE", `The ${plan.name} plan can't be bought online yet.`);

  const sub = await getSubscription(ctx.organizationId);
  if (sub.provider === provider.id && sub.providerSubscriptionId && LIVE.has(sub.status)) {
    throw new ConflictError("You already have a subscription. Use “Manage billing” to change plans.");
  }
  const { url } = await provider.createCheckoutSession({
    organizationId: ctx.organizationId,
    planKey: plan.key,
    priceId,
    customerId: sub.provider === provider.id ? sub.providerCustomerId : null,
    successUrl: billingUrl("?checkout=success"),
    cancelUrl: billingUrl("?checkout=canceled"),
  });
  await recordAuditEvent(ctx, { action: "billing.checkout_started", entityType: "subscription", entityId: sub.id, metadata: { plan: plan.key, provider: provider.id } });
  return { url };
}

export async function openBillingPortal(ctx: AuthContext) {
  authorize(ctx, "billing:manage");
  await enforceRateLimit(ctx, "billing.session");
  const provider = getBillingProvider();
  const sub = await getSubscription(ctx.organizationId);
  if (!provider.onlinePayments || sub.provider !== provider.id || !sub.providerCustomerId) {
    throw new AppError("SERVICE_UNAVAILABLE", "There's no online billing account for this organization yet.");
  }
  return provider.createPortalSession({ customerId: sub.providerCustomerId, returnUrl: billingUrl() });
}

/**
 * Verifies and applies a provider webhook. Each event is applied once
 * (recorded in billing_events); since the state is fetched fresh from the
 * provider, re-applying would be harmless anyway.
 */
export async function handleBillingWebhook(rawBody: string, headers: Headers): Promise<{ status: "applied" | "ignored" | "duplicate" }> {
  const provider = getBillingProvider();
  const event = await provider.parseWebhook(rawBody, headers);

  return getDb().$transaction(async (tx) => {
    const inserted = await tx.billingEvent.createMany({ data: [{ provider: provider.id, eventId: event.id, type: event.type }], skipDuplicates: true });
    if (inserted.count === 0) return { status: "duplicate" as const };
    if (!event.subscription) return { status: "ignored" as const };

    const state = event.subscription;
    const before = await tx.subscription.findFirst({
      where: { OR: [{ providerSubscriptionId: state.providerSubscriptionId }, ...(state.organizationId ? [{ organizationId: state.organizationId }] : [])] },
      select: { planKey: true, status: true },
    });
    const organizationId = await applyProviderSubscription(event.subscription, tx);
    if (!organizationId) return { status: "ignored" as const };

    await tx.billingEvent.update({ where: { provider_eventId: { provider: provider.id, eventId: event.id } }, data: { organizationId } });
    const after = await tx.subscription.findUnique({ where: { organizationId }, select: { id: true, planKey: true, status: true } });
    if (after && (after.planKey !== before?.planKey || after.status !== before?.status)) {
      await recordSystemAuditEvent(
        organizationId,
        { action: "billing.subscription_changed", entityType: "subscription", entityId: after.id, metadata: { from: before ?? null, to: { planKey: after.planKey, status: after.status }, event: event.type } },
        tx,
      );
    }
    logger.info("Billing webhook applied", { provider: provider.id, type: event.type, organizationId });
    return { status: "applied" as const };
  });
}
