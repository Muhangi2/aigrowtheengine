import "server-only";
import { z } from "zod";
import { PLAN_DEFAULTS, type PlanDefinition } from "@/config/plan-defaults";
import { Prisma, type Plan as PlanRow } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import type { PlanLimits } from "@/lib/billing/rules";
import { NotFoundError } from "@/lib/errors";

/** A plan as the rest of the app sees it (numbers, not Decimals). */
export type Plan = PlanLimits & {
  key: string;
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  currency: string;
  providerPriceIds: Record<string, string>;
  isPublic: boolean;
  active: boolean;
  sortOrder: number;
};

const priceIdsSchema = z.record(z.string(), z.string()).catch({});

export function toPlan(row: PlanRow): Plan {
  return {
    key: row.key,
    name: row.name,
    description: row.description,
    priceMonthlyCents: row.priceMonthlyCents,
    currency: row.currency,
    maxActiveWebsites: row.maxActiveWebsites,
    maxPagesPerPeriod: row.maxPagesPerPeriod,
    maxAiCostPerPeriodUsd: row.maxAiCostPerPeriodUsd === null ? null : Number(row.maxAiCostPerPeriodUsd),
    maxTokensPerPeriod: row.maxTokensPerPeriod,
    providerPriceIds: priceIdsSchema.parse(row.providerPriceIds),
    isPublic: row.isPublic,
    active: row.active,
    sortOrder: row.sortOrder,
  };
}

/** Plans customers can choose, cheapest first. */
export async function listPublicPlans(): Promise<Plan[]> {
  const query = () => getDb().plan.findMany({ where: { active: true, isPublic: true }, orderBy: [{ sortOrder: "asc" }, { priceMonthlyCents: "asc" }] });
  let rows = await query();
  if (rows.length === 0 && (await getDb().plan.count()) === 0) {
    await ensurePlans();
    rows = await query();
  }
  return rows.map(toPlan);
}

export async function getPlan(key: string, db: Prisma.TransactionClient = getDb()): Promise<Plan> {
  const row = await db.plan.findUnique({ where: { key } });
  if (!row) throw new NotFoundError("Plan");
  return toPlan(row);
}

/** The plan whose price at the given provider is `priceId` (used for webhooks). */
export async function findPlanByProviderPrice(provider: string, priceId: string, db: Prisma.TransactionClient = getDb()): Promise<Plan | null> {
  const row = await db.plan.findFirst({ where: { providerPriceIds: { path: [provider], equals: priceId } } });
  return row ? toPlan(row) : null;
}

const toData = (d: PlanDefinition) => ({
  name: d.name,
  description: d.description,
  priceMonthlyCents: d.priceMonthlyCents,
  currency: d.currency,
  maxActiveWebsites: d.maxActiveWebsites,
  maxPagesPerPeriod: d.maxPagesPerPeriod,
  maxAiCostPerPeriodUsd: d.maxAiCostPerPeriodUsd === null ? null : new Prisma.Decimal(d.maxAiCostPerPeriodUsd),
  maxTokensPerPeriod: d.maxTokensPerPeriod,
  isPublic: d.isPublic,
  sortOrder: d.sortOrder,
});

/**
 * Creates any plans from src/config/plan-defaults.ts that don't exist yet.
 * Existing rows are left alone (they may have been edited) unless
 * `overwrite` is set. `prices` sets provider price IDs, e.g.
 * { stripe: { starter: "price_123" } }.
 */
export async function syncPlanDefaults(options: { overwrite?: boolean; prices?: Record<string, Record<string, string>> } = {}, db = getDb()) {
  const result = { created: [] as string[], updated: [] as string[], unchanged: [] as string[] };
  for (const def of PLAN_DEFAULTS) {
    const existing = await db.plan.findUnique({ where: { key: def.key } });
    const priceIds = { ...(existing ? priceIdsSchema.parse(existing.providerPriceIds) : {}) };
    for (const [provider, byPlan] of Object.entries(options.prices ?? {})) {
      if (byPlan[def.key]) priceIds[provider] = byPlan[def.key];
    }
    if (!existing) {
      await db.plan.create({ data: { key: def.key, ...toData(def), providerPriceIds: priceIds } });
      result.created.push(def.key);
    } else if (options.overwrite || JSON.stringify(priceIds) !== JSON.stringify(existing.providerPriceIds)) {
      await db.plan.update({ where: { key: def.key }, data: { ...(options.overwrite ? toData(def) : {}), providerPriceIds: priceIds } });
      result.updated.push(def.key);
    } else {
      result.unchanged.push(def.key);
    }
  }
  return result;
}

/** Makes sure the default plans exist (a fresh database works without seeding). */
export async function ensurePlans(db: Prisma.TransactionClient = getDb()) {
  await db.plan.createMany({ data: PLAN_DEFAULTS.map((d) => ({ key: d.key, ...toData(d) })), skipDuplicates: true });
}
