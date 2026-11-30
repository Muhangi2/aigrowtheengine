import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import type { Access, Period, PlanLimits } from "@/lib/billing/rules";
import { usagePeriod } from "@/lib/billing/rules";
import { estimateCost } from "@/server/ai/pricing";
import type { TokenUsage } from "@/server/ai/types";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { accessFor, getSubscription } from "@/server/billing/subscription.service";

/**
 * Usage is an append-only ledger. Every entry has an idempotency key, so a
 * retried step can't count the same thing twice, while separate attempts
 * (which were each billed by the AI provider) are recorded separately.
 *
 * Meters: AI_REQUEST (one AI provider call), AI_INPUT_TOKENS and
 * AI_OUTPUT_TOKENS (with estimated cost), PAGE_GENERATED, PAGE_PUBLISHED.
 */

type Attribution = {
  organizationId: string;
  clientWorkspaceId?: string | null;
  userId?: string | null;
  workflowRunId?: string | null;
};

const base = (a: Attribution) => ({
  organizationId: a.organizationId,
  clientWorkspaceId: a.clientWorkspaceId ?? null,
  userId: a.userId ?? null,
  workflowRunId: a.workflowRunId ?? null,
});

/** Records one AI call: the request, its tokens and estimated cost. */
export async function recordAiUsage(
  attribution: Attribution & { model: string; usage: TokenUsage; idempotencyKey: string; purpose: string },
  db: Prisma.TransactionClient = getDb(),
) {
  const cost = estimateCost(attribution.model, attribution.usage);
  const common = { ...base(attribution), model: attribution.model };
  await db.usageLedger.createMany({
    data: [
      {
        ...common,
        meter: "AI_REQUEST",
        quantity: 1,
        metadata: { purpose: attribution.purpose, costKnown: cost !== null },
        idempotencyKey: `${attribution.idempotencyKey}:request`,
      },
      {
        ...common,
        meter: "AI_INPUT_TOKENS",
        quantity: attribution.usage.inputTokens,
        costUsd: cost ? new Prisma.Decimal(cost.inputUsd) : null,
        metadata: { purpose: attribution.purpose, cachedTokens: attribution.usage.cachedInputTokens },
        idempotencyKey: `${attribution.idempotencyKey}:input`,
      },
      {
        ...common,
        meter: "AI_OUTPUT_TOKENS",
        quantity: attribution.usage.outputTokens,
        costUsd: cost ? new Prisma.Decimal(cost.outputUsd) : null,
        metadata: { purpose: attribution.purpose, reasoningTokens: attribution.usage.reasoningTokens },
        idempotencyKey: `${attribution.idempotencyKey}:output`,
      },
    ],
    skipDuplicates: true,
  });
  return cost;
}

export async function recordPageGenerated(attribution: Attribution & { idempotencyKey: string; pageId: string }, db: Prisma.TransactionClient = getDb()) {
  await db.usageLedger.createMany({
    data: [{ ...base(attribution), meter: "PAGE_GENERATED", quantity: 1, metadata: { pageId: attribution.pageId }, idempotencyKey: attribution.idempotencyKey }],
    skipDuplicates: true,
  });
}

/** Counted once per published version (re-publishing the same version doesn't count again). */
export async function recordPagePublished(
  attribution: Attribution & { pageId: string; pageVersionId: string },
  db: Prisma.TransactionClient = getDb(),
) {
  await db.usageLedger.createMany({
    data: [
      {
        ...base(attribution),
        meter: "PAGE_PUBLISHED",
        quantity: 1,
        metadata: { pageId: attribution.pageId, pageVersionId: attribution.pageVersionId },
        idempotencyKey: `page-published:${attribution.pageVersionId}`,
      },
    ],
    skipDuplicates: true,
  });
}

// ---------------------------------------------------------------------------
// Summaries
// ---------------------------------------------------------------------------

export type MeterTotals = {
  /** Page generation jobs requested (including ones that failed). */
  generationRequests: number;
  aiRequests: number;
  inputTokens: number;
  outputTokens: number;
  tokens: number;
  costUsd: number;
  pagesGenerated: number;
  pagesPublished: number;
};

export type UsageSummary = {
  period: { start: string; end: string; source: Period["source"] };
  plan: { key: string; name: string; priceMonthlyCents: number; currency: string };
  subscription: {
    status: string;
    provider: string;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    hasBillingAccount: boolean;
  };
  access: Access;
  totals: MeterTotals;
  activeWebsites: number;
  members: number;
  limits: PlanLimits;
};

const round6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

async function meterTotals(organizationId: string, period: { start: Date; end: Date }, db: Prisma.TransactionClient): Promise<MeterTotals> {
  const [rows, generationRequests] = await Promise.all([
    db.usageLedger.groupBy({
      by: ["meter"],
      where: { organizationId, occurredAt: { gte: period.start, lt: period.end } },
      _sum: { quantity: true, costUsd: true },
    }),
    db.workflowRun.count({ where: { organizationId, type: "CONTENT_GENERATION", createdAt: { gte: period.start, lt: period.end } } }),
  ]);
  const q = (meter: string) => rows.find((r) => r.meter === meter)?._sum.quantity ?? 0;
  const inputTokens = q("AI_INPUT_TOKENS");
  const outputTokens = q("AI_OUTPUT_TOKENS");
  return {
    generationRequests,
    aiRequests: q("AI_REQUEST"),
    inputTokens,
    outputTokens,
    tokens: inputTokens + outputTokens,
    costUsd: round6(rows.reduce((total, r) => total + Number(r._sum.costUsd ?? 0), 0)),
    pagesGenerated: q("PAGE_GENERATED"),
    pagesPublished: q("PAGE_PUBLISHED"),
  };
}

export function countActiveWebsites(organizationId: string, db: Prisma.TransactionClient = getDb()) {
  return db.website.count({ where: { organizationId, status: "ACTIVE" } });
}

/** Usage in the current period against the organisation's plan. */
export async function getUsageSummary(organizationId: string, now = new Date(), db: Prisma.TransactionClient = getDb()): Promise<UsageSummary> {
  const sub = await getSubscription(organizationId, now, db);
  const period = usagePeriod(sub, now);
  const [totals, activeWebsites, members] = await Promise.all([
    meterTotals(organizationId, period, db),
    countActiveWebsites(organizationId, db),
    db.membership.count({ where: { organizationId } }),
  ]);
  const { plan } = sub;
  return {
    period: { start: period.start.toISOString(), end: period.end.toISOString(), source: period.source },
    plan: { key: plan.key, name: plan.name, priceMonthlyCents: plan.priceMonthlyCents, currency: plan.currency },
    subscription: {
      status: sub.status,
      provider: sub.provider,
      trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
      currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      hasBillingAccount: Boolean(sub.providerCustomerId),
    },
    access: accessFor(sub, now),
    totals,
    activeWebsites,
    members,
    limits: {
      maxActiveWebsites: plan.maxActiveWebsites,
      maxPagesPerPeriod: plan.maxPagesPerPeriod,
      maxAiCostPerPeriodUsd: plan.maxAiCostPerPeriodUsd,
      maxTokensPerPeriod: plan.maxTokensPerPeriod,
    },
  };
}

export type WorkspaceUsage = Omit<MeterTotals, "generationRequests" | "inputTokens" | "outputTokens"> & { workspaceId: string | null; name: string };
export type DailyUsage = { date: string; aiRequests: number; costUsd: number; pagesGenerated: number };

/** Usage per client workspace, and per day, over a period (for re-billing clients). */
export async function getUsageBreakdown(organizationId: string, period: { start: Date; end: Date }, now = new Date(), db: Prisma.TransactionClient = getDb()) {
  const [byWs, workspaces, daily] = await Promise.all([
    db.usageLedger.groupBy({
      by: ["clientWorkspaceId", "meter"],
      where: { organizationId, occurredAt: { gte: period.start, lt: period.end } },
      _sum: { quantity: true, costUsd: true },
    }),
    db.clientWorkspace.findMany({ where: { organizationId }, select: { id: true, name: true } }),
    db.$queryRaw<{ day: string; meter: string; quantity: bigint; cost: Prisma.Decimal | null }[]>`
      SELECT to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, meter::text AS meter,
             SUM(quantity)::bigint AS quantity, SUM(cost_usd) AS cost
      FROM usage_ledger
      WHERE organization_id = ${organizationId}::uuid AND occurred_at >= ${period.start} AND occurred_at < ${period.end}
      GROUP BY 1, 2`,
  ]);

  const names = new Map(workspaces.map((w) => [w.id, w.name]));
  const perWs = new Map<string | null, WorkspaceUsage>();
  for (const r of byWs) {
    const id = r.clientWorkspaceId;
    const row = perWs.get(id) ?? { workspaceId: id, name: id ? (names.get(id) ?? "Deleted business") : "Not attributed", aiRequests: 0, tokens: 0, costUsd: 0, pagesGenerated: 0, pagesPublished: 0 };
    const qty = r._sum.quantity ?? 0;
    if (r.meter === "AI_REQUEST") row.aiRequests += qty;
    if (r.meter === "AI_INPUT_TOKENS" || r.meter === "AI_OUTPUT_TOKENS") row.tokens += qty;
    if (r.meter === "PAGE_GENERATED") row.pagesGenerated += qty;
    if (r.meter === "PAGE_PUBLISHED") row.pagesPublished += qty;
    row.costUsd = round6(row.costUsd + Number(r._sum.costUsd ?? 0));
    perWs.set(id, row);
  }

  // One entry per day of the period so far, zero-filled.
  const days = new Map<string, DailyUsage>();
  const last = Math.min(period.end.getTime(), now.getTime() + 1);
  for (let t = Date.UTC(period.start.getUTCFullYear(), period.start.getUTCMonth(), period.start.getUTCDate()); t < last; t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    days.set(date, { date, aiRequests: 0, costUsd: 0, pagesGenerated: 0 });
  }
  for (const r of daily) {
    const d = days.get(r.day) ?? { date: r.day, aiRequests: 0, costUsd: 0, pagesGenerated: 0 };
    if (r.meter === "AI_REQUEST") d.aiRequests += Number(r.quantity);
    if (r.meter === "PAGE_GENERATED") d.pagesGenerated += Number(r.quantity);
    d.costUsd = round6(d.costUsd + Number(r.cost ?? 0));
    days.set(r.day, d);
  }

  return {
    byWorkspace: [...perWs.values()].sort((a, b) => b.costUsd - a.costUsd || b.pagesGenerated - a.pagesGenerated),
    daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** For the dashboard (every member can see their organisation's usage). */
export async function getMyOrganizationUsage(ctx: AuthContext) {
  authorize(ctx, "content:view");
  return getUsageSummary(ctx.organizationId);
}
