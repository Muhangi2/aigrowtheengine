import "server-only";
import { RATE_LIMITS, type RateLimitName } from "@/config/rate-limits";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { AuthContext } from "@/server/auth/types";

/**
 * Fixed-window rate limiting in PostgreSQL: one atomic upsert per check, so
 * it works across serverless instances without extra infrastructure (no
 * Redis). Fine for the low-volume, high-cost operations it guards; it isn't
 * meant for per-request API throttling at high traffic.
 */

export type RateLimitResult = { allowed: boolean; count: number; limit: number; resetAt: Date };

export async function hitRateLimit(key: string, limit: number, windowSeconds: number, now = new Date()): Promise<RateLimitResult> {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const [row] = await getDb().$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limit_buckets (key, window_start, count) VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limit_buckets.count + 1
    RETURNING count`;

  // Opportunistic cleanup of expired windows (about 1 in 100 calls).
  if (Math.random() < 0.01) {
    getDb()
      .$executeRaw`DELETE FROM rate_limit_buckets WHERE window_start < ${new Date(now.getTime() - 24 * 3600 * 1000)}`
      .catch(() => undefined);
  }
  return { allowed: row.count <= limit, count: row.count, limit, resetAt: new Date(windowStart.getTime() + windowMs) };
}

/** Throws RATE_LIMITED (429) when the caller has used up the named limit. */
export async function enforceRateLimit(ctx: AuthContext, name: RateLimitName, now = new Date()) {
  const rule = RATE_LIMITS[name];
  const subject = rule.per === "user" ? `user:${ctx.userId}` : `org:${ctx.organizationId}`;
  const result = await hitRateLimit(`${name}:${subject}`, rule.limit, rule.windowSeconds, now);
  if (!result.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((result.resetAt.getTime() - now.getTime()) / 1000));
    logger.warn("Rate limit exceeded", { limit: name, organizationId: ctx.organizationId, userId: ctx.userId, count: result.count });
    throw new AppError("RATE_LIMITED", `Too many requests. Try again in ${retryAfterSeconds < 120 ? `${retryAfterSeconds} seconds` : `${Math.ceil(retryAfterSeconds / 60)} minutes`}.`, {
      details: { limit: name, retryAfterSeconds },
    });
  }
}
