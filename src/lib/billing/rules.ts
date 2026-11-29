/**
 * Pure billing rules (no I/O), shared by the server and tests:
 * what a subscription status allows, which period usage counts against,
 * and which plan limits are reached.
 */

export type SubscriptionStatus = "TRIALING" | "ACTIVE" | "PAST_DUE" | "UNPAID" | "INCOMPLETE" | "PAUSED" | "CANCELED";

export type SubscriptionLike = {
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  pastDueSince: Date | null;
  cancelAtPeriodEnd: boolean;
};

export type AccessState = "trial" | "active" | "grace" | "trial_ended" | "payment_overdue" | "inactive" | "canceled";

export type Access = {
  state: AccessState;
  /** Whether new AI spending (generation) is allowed. Reading and editing always are. */
  canUseAi: boolean;
  message: string;
};

const DAY = 24 * 60 * 60 * 1000;
const fmt = (d: Date) => d.toISOString().slice(0, 10);

export function subscriptionAccess(sub: SubscriptionLike, now: Date, graceDays: number): Access {
  switch (sub.status) {
    case "TRIALING":
      if (sub.trialEndsAt && sub.trialEndsAt <= now) {
        return { state: "trial_ended", canUseAi: false, message: "Your free trial has ended. Choose a plan to keep generating content." };
      }
      return { state: "trial", canUseAi: true, message: sub.trialEndsAt ? `Free trial until ${fmt(sub.trialEndsAt)}.` : "Free trial." };
    case "ACTIVE":
      return {
        state: "active",
        canUseAi: true,
        message: sub.cancelAtPeriodEnd && sub.currentPeriodEnd ? `Active; cancels on ${fmt(sub.currentPeriodEnd)}.` : "Active.",
      };
    case "PAST_DUE": {
      const since = sub.pastDueSince ?? now;
      const graceEnds = new Date(since.getTime() + graceDays * DAY);
      if (now < graceEnds) {
        return { state: "grace", canUseAi: true, message: `Payment failed. Update your payment method by ${fmt(graceEnds)} to avoid interruption.` };
      }
      return { state: "payment_overdue", canUseAi: false, message: "Payment is overdue. Update your payment method to resume content generation." };
    }
    case "UNPAID":
      return { state: "payment_overdue", canUseAi: false, message: "Payment is overdue. Update your payment method to resume content generation." };
    case "INCOMPLETE":
      return { state: "inactive", canUseAi: false, message: "The first payment hasn't completed yet." };
    case "PAUSED":
      return { state: "inactive", canUseAi: false, message: "Your subscription is paused." };
    case "CANCELED":
      return { state: "canceled", canUseAi: false, message: "Your subscription has ended. Choose a plan to resume content generation." };
  }
}

export type Period = { start: Date; end: Date; source: "subscription" | "calendar" };

/**
 * The period usage is counted in: the subscription's current period when it
 * covers `now` (billing provider periods, or the trial), otherwise the
 * calendar month in UTC.
 */
export function usagePeriod(sub: Pick<SubscriptionLike, "currentPeriodStart" | "currentPeriodEnd"> | null, now: Date): Period {
  if (sub?.currentPeriodStart && sub.currentPeriodEnd && sub.currentPeriodStart <= now && now < sub.currentPeriodEnd) {
    return { start: sub.currentPeriodStart, end: sub.currentPeriodEnd, source: "subscription" };
  }
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    source: "calendar",
  };
}

export type PlanLimits = {
  maxActiveWebsites: number | null;
  maxPagesPerPeriod: number | null;
  maxAiCostPerPeriodUsd: number | null;
  maxTokensPerPeriod: number | null;
};

export type GenerationUsage = { pagesGenerated: number; tokens: number; costUsd: number };

/** Limits that block another generation (each is reached at or above the limit). */
export function reachedGenerationLimits(usage: GenerationUsage, limits: PlanLimits): string[] {
  const reached: string[] = [];
  if (limits.maxPagesPerPeriod !== null && usage.pagesGenerated >= limits.maxPagesPerPeriod) {
    reached.push(`${limits.maxPagesPerPeriod} generated pages`);
  }
  if (limits.maxAiCostPerPeriodUsd !== null && usage.costUsd >= limits.maxAiCostPerPeriodUsd) {
    reached.push(`$${limits.maxAiCostPerPeriodUsd.toFixed(2)} of AI usage`);
  }
  if (limits.maxTokensPerPeriod !== null && usage.tokens >= limits.maxTokensPerPeriod) {
    reached.push(`${limits.maxTokensPerPeriod.toLocaleString("en")} AI tokens`);
  }
  return reached;
}

/** Formats a price for display; the amount itself always comes from the plan row. */
export function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}
