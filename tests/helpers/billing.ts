import type { SubscriptionStatus } from "@/generated/prisma/enums";
import { db } from "./db";

const DAY = 86_400_000;

type Limits = {
  maxActiveWebsites?: number | null;
  maxPagesPerPeriod?: number | null;
  maxAiCostPerPeriodUsd?: number | null;
  maxTokensPerPeriod?: number | null;
};

/**
 * Puts an organisation on a test plan (unlimited unless limits are given)
 * with the given subscription state. Period: 10 days ago to 20 days ahead.
 */
export async function subscribe(
  organizationId: string,
  options: Limits & { status?: SubscriptionStatus; planKey?: string; now?: Date; pastDueSince?: Date | null; trialEndsAt?: Date | null } = {},
) {
  const now = options.now ?? new Date();
  const planKey = options.planKey ?? "test";
  const limits = {
    maxActiveWebsites: options.maxActiveWebsites ?? null,
    maxPagesPerPeriod: options.maxPagesPerPeriod ?? null,
    maxAiCostPerPeriodUsd: options.maxAiCostPerPeriodUsd ?? null,
    maxTokensPerPeriod: options.maxTokensPerPeriod ?? null,
  };
  await db.plan.upsert({
    where: { key: planKey },
    create: { key: planKey, name: `Plan ${planKey}`, priceMonthlyCents: 1000, ...limits },
    update: limits,
  });
  const data = {
    planKey,
    status: options.status ?? "ACTIVE",
    currentPeriodStart: new Date(now.getTime() - 10 * DAY),
    currentPeriodEnd: new Date(now.getTime() + 20 * DAY),
    pastDueSince: options.pastDueSince ?? null,
    trialEndsAt: options.trialEndsAt ?? null,
  };
  return db.subscription.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data });
}
