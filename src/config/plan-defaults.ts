/**
 * Starting values for the `plans` table. THE ONLY PLACE PRICES APPEAR IN CODE.
 *
 * The prices are pricing hypotheses, not decisions. The app never reads this
 * file at request time: `npm run plans:seed` copies it into the database, and
 * everything else reads plans from there. To change a price or limit:
 *   - edit the row in the `plans` table (takes effect immediately), or
 *   - edit this file and run `npm run plans:seed -- --overwrite`.
 * With online payments, the amount charged is the billing provider's Price
 * (providerPriceIds), so update both together.
 *
 * Limits apply per billing period; null means unlimited.
 */
export type PlanDefinition = {
  key: string;
  name: string;
  description: string;
  priceMonthlyCents: number;
  currency: string;
  maxActiveWebsites: number | null;
  maxPagesPerPeriod: number | null;
  maxAiCostPerPeriodUsd: number | null;
  maxTokensPerPeriod: number | null;
  isPublic: boolean;
  sortOrder: number;
};

export const PLAN_DEFAULTS: readonly PlanDefinition[] = [
  {
    key: "starter",
    name: "Starter",
    description: "For one business website: a local shop, salon, clinic, online store or freelancer.",
    priceMonthlyCents: 1900,
    currency: "usd",
    maxActiveWebsites: 1,
    maxPagesPerPeriod: 10,
    maxAiCostPerPeriodUsd: 5,
    maxTokensPerPeriod: 1_000_000,
    isPublic: true,
    sortOrder: 10,
  },
  {
    key: "growth",
    name: "Growth",
    description: "For growing businesses with several websites, brands or locations.",
    priceMonthlyCents: 5900,
    currency: "usd",
    maxActiveWebsites: 5,
    maxPagesPerPeriod: 50,
    maxAiCostPerPeriodUsd: 25,
    maxTokensPerPeriod: 5_000_000,
    isPublic: true,
    sortOrder: 20,
  },
  {
    key: "agency",
    name: "Agency",
    description: "For agencies and multi-brand companies managing many websites.",
    priceMonthlyCents: 14900,
    currency: "usd",
    maxActiveWebsites: 20,
    maxPagesPerPeriod: 200,
    maxAiCostPerPeriodUsd: 100,
    maxTokensPerPeriod: 20_000_000,
    isPublic: true,
    sortOrder: 30,
  },
];
