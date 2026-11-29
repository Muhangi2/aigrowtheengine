# Production readiness review

Date: 29 Nov 2026. Scope: the whole application before its first production deployment. "Verified" means checked by automated tests or by running it; "not verified" means implemented but never exercised against the real service.

## Summary

| Area | Status | Verified by |
| --- | --- | --- |
| Authentication | Ready, pending real Clerk check | Integration tests with a fake Clerk adapter |
| Authorization | Ready | Permission matrix tests, per-service tests |
| Tenant isolation | Ready | Cross-tenant tests in every module; code review of queries |
| Database migrations | Ready | Drift check; all 13 migrations applied to an empty database through the Vercel build script |
| API validation | Ready | Zod schemas in services; validation tests |
| Error handling | Ready | Tests for error mapping; internals never returned |
| Logging and error reporting | Ready (improved in this review) | Unit tests |
| Rate limiting | Added in this review | Integration tests incl. concurrency |
| AI usage limits | Ready | Plan quota and subscription tests |
| Background workflow reliability | Ready, pending Inngest Cloud check | Inngest test engine; earlier run against the Inngest dev server |
| WordPress credential security | Ready (hardened in this review) | Unit/integration tests; earlier run against a real WordPress 6 |
| Audit logging | Recorded, no viewer | Integration tests |
| Automated tests and CI | Ready (CI added) | 619 tests passing; CI workflow written, not yet run on GitHub |

## Findings by area

**Authentication.** Clerk handles sign-in. The organisation comes only from the verified session; when a membership isn't mirrored yet, it is confirmed with Clerk's API before access is granted. Pages redirect, API routes return 401/403 JSON. *Not verified:* sign-in with a real Clerk instance in a browser.

**Authorization.** Roles (Owner, Admin, Editor, Viewer) live in the database. Every service calls `authorize`, and entry points check too, so a missed guard can't skip it. Billing is owner-only.

**Tenant isolation.** Every query is scoped by the session's organisation; tenant tables use composite foreign keys `(organizationId, id)`. Queries keyed by `id` alone were reviewed: each reuses an id loaded under the organisation filter in the same request or transaction. Stored credentials are encrypted with the organisation, website and provider as authenticated data, so a ciphertext copied to another tenant fails to decrypt.

**Database migrations.** 13 forward-only migrations. CI fails if the schema and migrations drift. Production deployments run `prisma migrate deploy` through a direct (non-pooled) connection before building; previews don't touch the database unless configured with their own. Migrations must be backwards compatible (documented expand/contract approach). No down-migrations: recovery is restore-from-backup or a forward fix.

**API validation and error handling.** Input is parsed with Zod in the services, so Server Actions and Route Handlers share it. Expected failures are `AppError`s with a status; validation errors are 422 with field errors; anything unexpected is a generic 500 and is reported. Webhooks verify signatures on the raw body (Clerk, Stripe) or the signing key (Inngest).

**Logging, monitoring, error reporting.** Structured JSON logs. *Added:* `reportError` (one structured line with a grouping fingerprint, optional Slack-compatible alert webhook without request data), wired into Next's `onRequestError`, the API and action wrappers and final workflow failures; configuration checks at start-up, in the health check (counts only) and as `npm run env:check`.

**Rate limiting.** *Was missing.* *Added:* PostgreSQL-backed fixed-window limits (no new infrastructure) on generation, publishing, WordPress connect/verify, Google connect/sync, CSV import and billing sessions, with `Retry-After`.

**AI usage limits.** Plan quotas (pages, estimated cost, tokens per period) and subscription status are checked when generation is requested and again right before the AI call; retries never double-count usage. Runs already in flight can finish, so a period can end slightly over a limit. Recommended in addition: a monthly spend limit on the OpenAI project.

**Background workflows.** Retries with backoff for transient errors, immediate failure for permanent ones, idempotency per workflow run, per-organisation concurrency, timeouts, a failure handler that marks runs and pages failed, and a 15-minute maintenance job for stuck runs. The route allows 300 s per invocation and checkpoints at 240 s. *Not verified:* Inngest Cloud (sync, signing, cron schedules).

**WordPress credential security.** Application Passwords (a least-privilege WordPress user is recommended), AES-256-GCM with key versions for rotation, decrypted only on the server right before use, never sent to the browser or logged. Outbound requests are SSRF-protected. *Hardened:* the development-only private-host switch is now ignored in production, and its presence fails the production config check.

**Audit logging.** Append-only events for workspace, website, keyword, opportunity, page lifecycle (generate, edit, submit, approve, request changes, publish), integration, member-role and billing changes, with actor and organisation. *Gap:* no screen or export to read them, and no retention policy.

**Automated tests.** 34 files, 619 tests, real PostgreSQL for integration tests, fakes for external services. *Gaps:* no browser end-to-end test of the core flow; OpenAI, Google, Clerk and Stripe have never been called for real.

## Other changes in this review

- Security headers (HSTS, nosniff, frame denial, referrer and permissions policies); no CSP yet.
- `vercel.json` and the `vercel-build` script (config gate → migrations → plan seeding → build).
- GitHub Actions CI: lint, type check, migration drift, tests on PostgreSQL 17, build without secrets, `npm audit`.
- `effect` pinned to a patched release (Prisma CLI dependency). Remaining advisories are inside Inngest's dependencies (zod 3, OpenTelemetry) and need an Inngest release.

## Required before production

1. Accounts and secrets: managed PostgreSQL with backups, Clerk production instance and webhook, Inngest app (Vercel integration), OpenAI project key with a spend limit, `CREDENTIALS_ENCRYPTION_KEY` generated and backed up, Google OAuth client (consent screen verified for the Search Console scope) if Search Console is offered at launch.
2. `npm run env:check` passing for the production environment.
3. Push the repository to GitHub, make CI a required check, connect Vercel.
4. Staging run of the core flow with real services: sign up → client workspace → website → opportunity → generate (real OpenAI) → review → approve → publish to a WordPress staging site; confirm runs in the Inngest dashboard and `GET /api/health` is 200.
5. Decide the billing provider for the business's country (default is manual billing).
6. Uptime monitor on `/api/health`, alert webhook, Inngest failure alerts.

## Recommended soon after

- Browser end-to-end test of the core flow (e.g. Playwright) in CI.
- An audit log viewer for owners, and a retention policy.
- A Content-Security-Policy tuned for Clerk.
- Upgrade Inngest when its zod dependency moves to v4.
