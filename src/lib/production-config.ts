/**
 * Production configuration checks (pure: takes an environment record).
 *
 * Used by the Vercel build (fails a production deploy on errors), at server
 * start-up (logged), by the health check (counts only) and by
 * `npm run env:check`. Reports variable names and problems, never values.
 */

export type ConfigIssue = { severity: "error" | "warning"; variable: string; problem: string };

type Env = Record<string, string | undefined>;

const set = (v: string | undefined) => typeof v === "string" && v.trim() !== "";

function isLocalHost(url: string) {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local");
  } catch {
    return false;
  }
}

export function checkProductionConfig(env: Env): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const error = (variable: string, problem: string) => issues.push({ severity: "error", variable, problem });
  const warning = (variable: string, problem: string) => issues.push({ severity: "warning", variable, problem });
  const require = (variable: string, why: string) => {
    if (!set(env[variable])) error(variable, `Required: ${why}`);
  };

  // Database
  require("DATABASE_URL", "PostgreSQL connection string");
  if (set(env.DATABASE_URL)) {
    if (!/^postgres(ql)?:\/\//.test(env.DATABASE_URL!)) error("DATABASE_URL", "Must be a postgres:// or postgresql:// URL");
    else if (isLocalHost(env.DATABASE_URL!)) error("DATABASE_URL", "Points at localhost; use the managed database");
    else if (!/[?&]sslmode=(require|verify-full|verify-ca)/.test(env.DATABASE_URL!)) warning("DATABASE_URL", "No sslmode=require; managed databases should use TLS");
  }

  // Public URL
  const appUrl = env.NEXT_PUBLIC_APP_URL;
  if (!set(appUrl)) error("NEXT_PUBLIC_APP_URL", "Required: used for OAuth redirects, billing return URLs and links");
  else if (!appUrl!.startsWith("https://") || isLocalHost(appUrl!)) error("NEXT_PUBLIC_APP_URL", "Must be the public https URL of the app");

  // Authentication
  require("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "Clerk publishable key");
  require("CLERK_SECRET_KEY", "Clerk secret key");
  if (env.CLERK_SECRET_KEY?.startsWith("sk_test_")) warning("CLERK_SECRET_KEY", "Clerk development instance key; use the production instance");
  require("CLERK_WEBHOOK_SIGNING_SECRET", "verifies Clerk webhooks that keep users, organisations and memberships in sync");

  // Background jobs
  if (set(env.INNGEST_DEV) && env.INNGEST_DEV !== "0" && env.INNGEST_DEV !== "false") error("INNGEST_DEV", "Must not be set in production (it disables request signing)");
  require("INNGEST_EVENT_KEY", "sends workflow events to Inngest");
  require("INNGEST_SIGNING_KEY", "verifies requests from Inngest to /api/inngest");

  // Credential encryption
  require("CREDENTIALS_ENCRYPTION_KEY", "encrypts stored WordPress and Google credentials");
  for (const name of ["CREDENTIALS_ENCRYPTION_KEY", "CREDENTIALS_ENCRYPTION_KEY_PREVIOUS"]) {
    if (set(env[name]) && Buffer.from(env[name]!, "base64").length !== 32) error(name, "Must be 32 random bytes, base64-encoded (openssl rand -base64 32)");
  }
  if (env.WORDPRESS_ALLOW_PRIVATE_HOSTS === "true") error("WORDPRESS_ALLOW_PRIVATE_HOSTS", "Development only; must be false in production");

  // AI
  if (!set(env.OPENAI_API_KEY)) warning("OPENAI_API_KEY", "Not set: content generation will report “not configured”");

  // Google Search Console
  if (set(env.GOOGLE_OAUTH_CLIENT_ID) !== set(env.GOOGLE_OAUTH_CLIENT_SECRET)) error("GOOGLE_OAUTH_CLIENT_ID", "Set both GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET, or neither");
  else if (!set(env.GOOGLE_OAUTH_CLIENT_ID)) warning("GOOGLE_OAUTH_CLIENT_ID", "Not set: Search Console can't be connected");

  // Billing
  if (env.BILLING_PROVIDER === "stripe") {
    require("STRIPE_SECRET_KEY", "BILLING_PROVIDER=stripe");
    require("STRIPE_WEBHOOK_SECRET", "BILLING_PROVIDER=stripe");
    if (env.STRIPE_SECRET_KEY?.startsWith("sk_test_")) warning("STRIPE_SECRET_KEY", "Stripe test-mode key");
  }

  if (env.REQUIRE_HUMAN_APPROVAL === "false") warning("REQUIRE_HUMAN_APPROVAL", "Pages can be published without human approval");
  return issues;
}

/** Counts by severity, safe to expose publicly. */
export function summarizeIssues(issues: ConfigIssue[]) {
  return { errors: issues.filter((i) => i.severity === "error").length, warnings: issues.filter((i) => i.severity === "warning").length };
}
