import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { reachedGenerationLimits } from "@/lib/billing/rules";
import { AppError } from "@/lib/errors";
import { getSubscription } from "./subscription.service";
import { countActiveWebsites, getUsageSummary, type UsageSummary } from "@/server/usage/usage.service";

/**
 * Usage enforcement. Everything here reads limits from the organisation's
 * plan (database), never from constants.
 *
 * - Generation needs a subscription that allows AI use and room under the
 *   period's page, AI cost and token limits. It's checked when requested
 *   and again right before the AI call; runs already in flight can finish,
 *   so a period can end slightly over a limit.
 * - Active websites are capped by the plan. Reading, editing, reviewing and
 *   publishing existing content are never blocked by billing.
 */

export async function assertCanGenerate(organizationId: string, now = new Date()): Promise<UsageSummary> {
  const summary = await getUsageSummary(organizationId, now);
  if (!summary.access.canUseAi) {
    throw new AppError("PAYMENT_REQUIRED", summary.access.message, { details: { state: summary.access.state, plan: summary.plan.key } });
  }
  const reached = reachedGenerationLimits(summary.totals, summary.limits);
  if (reached.length) {
    const resets = summary.period.end.slice(0, 10);
    throw new AppError("QUOTA_EXCEEDED", `Your ${summary.plan.name} plan's limit is reached (${reached.join(", ")}). It resets on ${resets}, or upgrade your plan.`, {
      details: { plan: summary.plan.key, totals: summary.totals, limits: summary.limits, periodEnd: summary.period.end },
    });
  }
  return summary;
}

/**
 * Call inside the transaction that adds (or reactivates) a website. Takes a
 * per-organisation lock so two concurrent requests can't both pass the check.
 */
export async function assertCanAddActiveWebsite(organizationId: string, tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('active-websites'), hashtext(${organizationId}))`;
  const max = (await getSubscription(organizationId, new Date(), tx)).plan.maxActiveWebsites;
  if (max === null) return;
  const active = await countActiveWebsites(organizationId, tx);
  if (active >= max) {
    throw new AppError("QUOTA_EXCEEDED", `Your plan includes ${max} active website${max === 1 ? "" : "s"}. Archive one or upgrade your plan to add another.`, {
      details: { activeWebsites: active, maxActiveWebsites: max },
    });
  }
}
