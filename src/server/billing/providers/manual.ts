import { AppError } from "@/lib/errors";
import type { BillingProvider } from "./types";

/**
 * No online payments. Plans are assigned by an operator
 * (`npm run billing:set-plan`), e.g. after an invoice is paid by bank
 * transfer. The default until a payment provider is confirmed for the
 * business's country.
 */
export const manualBillingProvider: BillingProvider = {
  id: "manual",
  onlinePayments: false,
  async createCheckoutSession() {
    throw new AppError("SERVICE_UNAVAILABLE", "Online payment isn't available yet. Contact us to change your plan.");
  },
  async createPortalSession() {
    throw new AppError("SERVICE_UNAVAILABLE", "Online billing isn't available yet. Contact us about invoices or your plan.");
  },
  async parseWebhook() {
    throw new AppError("BAD_REQUEST", "No billing provider is configured to send webhooks.");
  },
};
