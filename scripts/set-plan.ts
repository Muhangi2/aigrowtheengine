/**
 * Operator tool for manual billing (invoices, bank transfer, complimentary
 * plans): sets an organisation's plan and subscription status.
 *
 *   npm run billing:set-plan -- <organizationId> <planKey> [status] [days]
 *   npm run billing:set-plan -- 0190… growth ACTIVE 30
 *
 * status: TRIALING | ACTIVE | PAST_DUE | UNPAID | PAUSED | CANCELED (default ACTIVE)
 */
import "dotenv/config";
import { SubscriptionStatus } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { setSubscriptionManually } from "@/server/billing/subscription.service";

async function main() {
  const [organizationId, planKey, status = "ACTIVE", days = "30"] = process.argv.slice(2);
  if (!organizationId || !planKey) throw new Error("Usage: npm run billing:set-plan -- <organizationId> <planKey> [status] [days]");
  if (!(status in SubscriptionStatus)) throw new Error(`Unknown status ${status}`);
  const sub = await setSubscriptionManually(organizationId, { planKey, status: status as SubscriptionStatus, periodDays: Number(days) });
  console.log(`Organisation ${organizationId}: ${sub.planKey}, ${sub.status}, until ${sub.currentPeriodEnd?.toISOString().slice(0, 10)}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => getDb().$disconnect());
