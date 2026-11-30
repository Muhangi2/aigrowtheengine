/**
 * Application rate limits, per subject (user or organisation) and window.
 * They protect costly or sensitive operations (AI calls, outbound requests to
 * customer sites, OAuth, payment pages) from floods and scripted abuse. Plan
 * quotas (billing) limit total usage; these limit bursts.
 *
 * Edge-level protection (e.g. Vercel Firewall rules) can be added on top.
 */
export const RATE_LIMITS = {
  /** Requests to generate a page (each can spend AI budget). */
  "content.generate": { limit: 30, windowSeconds: 60 * 10, per: "user" },
  /** Publishing / draft syncs to WordPress. */
  "content.publish": { limit: 60, windowSeconds: 60 * 10, per: "organization" },
  /** Connecting or verifying a WordPress site (outbound requests to a URL the customer supplies). */
  "wordpress.connect": { limit: 10, windowSeconds: 60 * 10, per: "organization" },
  /** Starting Google sign-in, listing properties, manual syncs. */
  "google.connect": { limit: 20, windowSeconds: 60 * 10, per: "organization" },
  /** On-demand URL inspections (each uses Search Console's daily per-property quota). */
  "google.inspect": { limit: 30, windowSeconds: 60 * 10, per: "organization" },
  /** Keyword CSV imports. */
  "keywords.import": { limit: 20, windowSeconds: 60 * 10, per: "user" },
  /** Opening checkout or the billing portal. */
  "billing.session": { limit: 10, windowSeconds: 60 * 10, per: "organization" },
} as const satisfies Record<string, { limit: number; windowSeconds: number; per: "user" | "organization" }>;

export type RateLimitName = keyof typeof RATE_LIMITS;
