/**
 * Copies the plan defaults (src/config/plan-defaults.ts) into the `plans`
 * table. Existing plans are left as they are unless --overwrite is given, so
 * prices and limits edited in the database aren't lost.
 *
 *   npm run plans:seed
 *   npm run plans:seed -- --overwrite
 *   npm run plans:seed -- --price starter=price_123 --price growth=price_456   (Stripe Price IDs)
 */
import "dotenv/config";
import { getDb } from "@/lib/db";
import { formatPrice } from "@/lib/billing/rules";
import { syncPlanDefaults, toPlan } from "@/server/billing/plans.service";

async function main() {
  const args = process.argv.slice(2);
  const overwrite = args.includes("--overwrite");
  const stripe: Record<string, string> = {};
  args.forEach((arg, i) => {
    if (arg !== "--price") return;
    const [plan, price] = (args[i + 1] ?? "").split("=");
    if (!plan || !price) throw new Error(`Expected --price <plan>=<priceId>, got "${args[i + 1] ?? ""}"`);
    stripe[plan] = price;
  });

  const result = await syncPlanDefaults({ overwrite, prices: Object.keys(stripe).length ? { stripe } : undefined });
  const list = (keys: string[]) => keys.join(", ") || "none";
  console.log(`Created: ${list(result.created)} · Updated: ${list(result.updated)} · Unchanged: ${list(result.unchanged)}`);

  const limit = (n: number | null) => (n === null ? "unlimited" : n.toLocaleString("en"));
  for (const row of await getDb().plan.findMany({ orderBy: { sortOrder: "asc" } })) {
    const p = toPlan(row);
    console.log(
      [
        `  ${p.key.padEnd(10)} ${formatPrice(p.priceMonthlyCents, p.currency)}/mo`,
        `websites ${limit(p.maxActiveWebsites)}`,
        `pages ${limit(p.maxPagesPerPeriod)}`,
        `AI cost ${p.maxAiCostPerPeriodUsd === null ? "unlimited" : formatPrice(p.maxAiCostPerPeriodUsd * 100, "usd")}`,
        `tokens ${limit(p.maxTokensPerPeriod)}`,
        `stripe price ${p.providerPriceIds.stripe ?? "(none)"}`,
        p.active ? "" : "inactive",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => getDb().$disconnect());
