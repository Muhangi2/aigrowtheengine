import "server-only";
import { z } from "zod";

/**
 * Server-side environment variables, validated on first use.
 *
 * Validation is lazy so `next build` succeeds without secrets present;
 * a missing or malformed variable fails loudly the first time it is read.
 * Add new variables to this schema and to .env.example together.
 */
const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (value) => /^postgres(ql)?:\/\//.test(value),
      "DATABASE_URL must be a postgres:// or postgresql:// URL",
    ),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),

  // AI content generation. The key is optional so the rest of the app runs
  // without it; generation reports "not configured" until it's set.
  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_MODEL: z.string().min(1).default("gpt-5.5"),

  // Billing. Plan prices and limits live in the database (`plans` table).
  /** "manual": no online payments, plans are assigned by an operator. */
  BILLING_PROVIDER: z.enum(["manual", "stripe"]).default("manual"),
  /** Plan new organisations start on (as a trial). */
  BILLING_DEFAULT_PLAN: z.string().min(1).default("starter"),
  BILLING_TRIAL_DAYS: z.coerce.number().int().min(0).default(14),
  /** Days AI features keep working after a payment fails. */
  BILLING_PAST_DUE_GRACE_DAYS: z.coerce.number().int().min(0).default(7),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),

  /** Google OAuth client for Search Console (optional until configured). */
  GOOGLE_OAUTH_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().min(1).optional(),

  /**
   * Publishing requires a person to approve the exact version (default).
   * "false" lifts only that rule; failing quality checks always block.
   */
  REQUIRE_HUMAN_APPROVAL: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/** For tests: forget the parsed environment so changes to process.env apply. */
export function resetServerEnvCache() {
  cached = undefined;
}

export function getServerEnv(): ServerEnv {
  if (cached) return cached;

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  cached = parsed.data;
  return cached;
}
