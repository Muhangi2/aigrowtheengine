"use server";

import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import { openBillingPortal, startCheckout } from "@/server/billing/billing.service";

// Arguments are untrusted; the services validate them and check billing:manage.

/** Returns the provider's hosted checkout page for a plan. */
export async function startCheckoutAction(planKey: string): Promise<ActionResult<{ url: string }>> {
  return runAuthedAction("billing:manage", (ctx) => startCheckout(ctx, String(planKey)));
}

/** Returns the provider's hosted billing portal (payment method, invoices, plan changes). */
export async function openBillingPortalAction(): Promise<ActionResult<{ url: string }>> {
  return runAuthedAction("billing:manage", (ctx) => openBillingPortal(ctx));
}
