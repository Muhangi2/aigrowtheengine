import { NextResponse } from "next/server";
import { isAppError } from "@/lib/errors";
import { logger, serializeError } from "@/lib/logger";
import { handleBillingWebhook } from "@/server/billing/billing.service";

/**
 * Webhooks from the billing provider (Stripe: point the endpoint at
 * <app>/api/webhooks/billing). Authenticated by the provider's signature,
 * so the raw body must be read untouched.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  try {
    const result = await handleBillingWebhook(rawBody, request.headers);
    return NextResponse.json({ received: true, ...result });
  } catch (error) {
    if (isAppError(error) && error.status < 500) {
      logger.warn("Billing webhook rejected", { reason: error.message });
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    // 500 makes the provider retry later.
    logger.error("Billing webhook failed", { error: serializeError(error) });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
