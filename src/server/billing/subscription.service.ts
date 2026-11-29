import "server-only";
import type { Prisma, Subscription, SubscriptionStatus } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { subscriptionAccess, type Access } from "@/lib/billing/rules";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { ensurePlans, findPlanByProviderPrice, getPlan, toPlan, type Plan } from "./plans.service";

const DAY = 24 * 60 * 60 * 1000;

export type SubscriptionWithPlan = Subscription & { plan: Plan };

/**
 * The organisation's subscription. Organisations without one (new sign-ups)
 * start a free trial of the default plan on first use.
 */
export async function getSubscription(organizationId: string, now = new Date(), db: Prisma.TransactionClient = getDb()): Promise<SubscriptionWithPlan> {
  const existing = await db.subscription.findUnique({ where: { organizationId }, include: { plan: true } });
  if (existing) return { ...existing, plan: toPlan(existing.plan) };

  const env = getServerEnv();
  let plan = await db.plan.findUnique({ where: { key: env.BILLING_DEFAULT_PLAN } });
  if (!plan) {
    await ensurePlans(db);
    plan = await db.plan.findUnique({ where: { key: env.BILLING_DEFAULT_PLAN } });
    if (!plan) throw new Error(`BILLING_DEFAULT_PLAN "${env.BILLING_DEFAULT_PLAN}" doesn't match any plan`);
  }
  const trialEndsAt = new Date(now.getTime() + env.BILLING_TRIAL_DAYS * DAY);
  // Upsert: two first requests at once must not create two trials.
  const created = await db.subscription.upsert({
    where: { organizationId },
    create: {
      organizationId,
      planKey: plan.key,
      status: "TRIALING",
      provider: "manual",
      trialEndsAt,
      currentPeriodStart: now,
      currentPeriodEnd: trialEndsAt,
    },
    update: {},
    include: { plan: true },
  });
  return { ...created, plan: toPlan(created.plan) };
}

export function accessFor(sub: Subscription, now = new Date()): Access {
  return subscriptionAccess(sub, now, getServerEnv().BILLING_PAST_DUE_GRACE_DAYS);
}

/** Subscription state reported by a billing provider (normalised). */
export type ProviderSubscriptionState = {
  provider: string;
  organizationId: string | null;
  providerCustomerId: string;
  providerSubscriptionId: string;
  priceId: string | null;
  status: SubscriptionStatus;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  trialEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
};

/**
 * Applies a provider's current subscription state. The provider is the
 * source of truth for status and periods; the plan comes from the price.
 * Returns the organisation updated, or null if it can't be matched.
 */
export async function applyProviderSubscription(state: ProviderSubscriptionState, db: Prisma.TransactionClient, now = new Date()) {
  const existing =
    (await db.subscription.findUnique({ where: { providerSubscriptionId: state.providerSubscriptionId } })) ??
    (state.organizationId ? await db.subscription.findUnique({ where: { organizationId: state.organizationId } }) : null);
  const organizationId = existing?.organizationId ?? state.organizationId;
  if (!organizationId || !(await db.organization.findUnique({ where: { id: organizationId }, select: { id: true } }))) {
    logger.warn("Billing event for an unknown organisation", { provider: state.provider, subscription: state.providerSubscriptionId });
    return null;
  }
  // A newer subscription replaced this one (e.g. re-subscribed after cancelling): ignore the old one.
  if (existing?.providerSubscriptionId && existing.providerSubscriptionId !== state.providerSubscriptionId && state.status === "CANCELED") {
    return organizationId;
  }

  let planKey = existing?.planKey;
  if (state.priceId) {
    const plan = await findPlanByProviderPrice(state.provider, state.priceId, db);
    if (plan) planKey = plan.key;
    else logger.error("Billing price doesn't match any plan", { provider: state.provider, priceId: state.priceId });
  }
  if (!planKey) planKey = getServerEnv().BILLING_DEFAULT_PLAN;

  const pastDueSince = state.status === "PAST_DUE" ? (existing?.status === "PAST_DUE" && existing.pastDueSince ? existing.pastDueSince : now) : null;
  const data = {
    planKey,
    status: state.status,
    provider: state.provider,
    providerCustomerId: state.providerCustomerId,
    providerSubscriptionId: state.providerSubscriptionId,
    currentPeriodStart: state.currentPeriodStart,
    currentPeriodEnd: state.currentPeriodEnd,
    trialEndsAt: state.trialEndsAt,
    cancelAtPeriodEnd: state.cancelAtPeriodEnd,
    pastDueSince,
  };
  await db.subscription.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data });
  return organizationId;
}

/**
 * Sets an organisation's plan and status by hand (operator tool, for the
 * manual billing provider: invoices, bank transfer, complimentary plans).
 */
export async function setSubscriptionManually(
  organizationId: string,
  input: { planKey: string; status: SubscriptionStatus; periodDays?: number },
  now = new Date(),
  db = getDb(),
) {
  if (!(await db.organization.findUnique({ where: { id: organizationId }, select: { id: true } }))) throw new NotFoundError("Organization");
  const plan = await getPlan(input.planKey, db);
  if (!plan.active) throw new ValidationError(`Plan "${plan.key}" is inactive`);
  const end = new Date(now.getTime() + (input.periodDays ?? 30) * DAY);
  const data = {
    planKey: plan.key,
    status: input.status,
    provider: "manual",
    providerSubscriptionId: null,
    currentPeriodStart: now,
    currentPeriodEnd: end,
    trialEndsAt: input.status === "TRIALING" ? end : null,
    cancelAtPeriodEnd: false,
    pastDueSince: input.status === "PAST_DUE" ? now : null,
  };
  return db.subscription.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data });
}
