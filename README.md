# Rankwell

AI-powered SEO and content operations for digital marketing agencies.

This repository is a single full-stack Next.js application. There is no separate backend service: server logic lives in Route Handlers, Server Components and Server Actions.

> **Status:** foundation, authentication and roles, client and website management, SEO opportunities, background jobs and single-page AI generation are in place. WordPress publishing and analytics come next.

## Tech stack

| Area      | Choice                                         |
| --------- | ---------------------------------------------- |
| Framework | Next.js 16 (App Router, Cache Components)      |
| Language  | TypeScript (strict)                            |
| UI        | React 19, Tailwind CSS 4, shadcn/ui (Base UI)  |
| Database  | PostgreSQL 17, Prisma 7 (`@prisma/adapter-pg`) |
| Validation| Zod 4                                          |

Planned: Clerk (auth), Inngest (background jobs), OpenAI SDK, WordPress REST API, Google Search Console API, Vercel.

## Prerequisites

- Node.js 20.9 or newer (developed on Node 24)
- npm
- Docker, for the local database. You can use any PostgreSQL 15+ instead; just point `DATABASE_URL` at it.

## Getting started

```bash
# 1. Install dependencies (this also generates the Prisma client)
npm install

# 2. Create your local env file
cp .env.example .env

# 3. Start PostgreSQL in Docker (port 5434)
npm run db:up

# 4. Apply database migrations
npm run db:migrate

# 5. Start the dev server
npm run dev
```

Open http://localhost:3000. The dashboard lives at `/dashboard`, and the health check is at `/api/health`.

The Docker database listens on **port 5434** so it doesn't clash with a Postgres already installed locally on 5432 or 5433.

## Environment variables

All variables are documented in [`.env.example`](.env.example). Server variables are validated with Zod in [`src/lib/env.ts`](src/lib/env.ts). Validation runs the first time a variable is read, so `next build` doesn't need secrets, while a missing value fails with a clear message at runtime.

| Variable              | Required | Description                                   |
| --------------------- | -------- | --------------------------------------------- |
| `DATABASE_URL`        | Yes      | PostgreSQL connection string                  |
| `NEXT_PUBLIC_APP_URL` | No       | Public base URL (default `http://localhost:3000`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Yes | Clerk API keys |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Recommended | Verifies Clerk webhooks |
| `NEXT_PUBLIC_CLERK_*_URL` | No | Sign-in/up paths and redirects (defaults in `.env.example`) |
| `BILLING_PROVIDER` | No | `manual` (default) or `stripe`; see [Usage & billing](#usage--billing) |
| `BILLING_DEFAULT_PLAN`, `BILLING_TRIAL_DAYS`, `BILLING_PAST_DUE_GRACE_DAYS` | No | Trial plan and length, grace period after a failed payment |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | With `stripe` | Stripe API key and webhook signing secret |

When you add a variable, update the Zod schema and `.env.example` together. Never commit `.env`.

## Scripts

| Command              | What it does                                                  |
| -------------------- | ------------------------------------------------------------- |
| `npm run dev`        | Start the dev server                                          |
| `npm run build`      | Production build                                              |
| `npm start`          | Serve the production build                                    |
| `npm run lint`       | ESLint                                                        |
| `npm run typecheck`  | Generate route and Prisma types, then run `tsc --noEmit`      |
| `npm test`           | Run the test suite (needs the database running)               |
| `npm run test:watch` | Tests in watch mode                                           |
| `npm run check`      | Lint, type check and test                                     |
| `npm run inngest:dev` | Start the Inngest dev server (background jobs) on port 8288 |
| `npm run content:try` | Generate one sample page with the real AI provider (no database writes) |
| `npm run workflows:verify` | End-to-end check of the job system (needs the app and the Inngest dev server running) |
| `npm run env:check -- <file>` | Check an environment file (e.g. from `vercel env pull`) against the production requirements |
| `npm run vercel-build` | Vercel's build command: config check, migrations and plan seeding (production), then `next build` |
| `npm run plans:seed` | Create the default plans in the database (`--overwrite`, `--price <plan>=<priceId>`) |
| `npm run billing:set-plan -- <orgId> <plan> [status] [days]` | Set an organisation's plan by hand (manual billing) |
| `npm run db:up`      | Start the local Postgres container and wait until it's healthy |
| `npm run db:down`    | Stop the local Postgres container (data is kept)              |
| `npm run db:migrate` | Create and apply a migration, then regenerate the client      |
| `npm run db:deploy`  | Apply existing migrations (CI or production)                  |
| `npm run db:generate`| Regenerate the Prisma client                                  |
| `npm run db:studio`  | Open Prisma Studio                                            |
| `npm run db:reset`   | Drop the database and re-apply all migrations (destroys data) |

## Project structure

```
prisma/
  schema.prisma            Data model
  migrations/              Generated SQL migrations (commit these)
prisma.config.ts           Prisma CLI config (schema path, DATABASE_URL)
docker-compose.yml         Local PostgreSQL

src/
  app/                     Routes only: keep these files thin
    (marketing)/           Public pages (landing page)
    (app)/dashboard/       Authenticated app shell and sections
      _components/         Components used only by the dashboard routes
    api/health/            GET /api/health
    error.tsx, global-error.tsx, not-found.tsx
  components/
    ui/                    shadcn/ui primitives (generated; edit sparingly)
    layout/                App shell: sidebar, header, theme toggle
    shared/                Reusable app components (PageHeader, EmptyState, StatCard, ErrorState, DetailList, skeletons…)
    forms/                 Form building blocks (FormField, NativeSelect, TagInput, FormActions)
    providers/             Client providers (theme, tooltips, toasts)
  config/                  Static config: site metadata, navigation
  hooks/                   Client hooks
  lib/                     Cross-cutting infrastructure
    env.ts                 Validated environment variables
    db.ts                  Prisma client (singleton, driver adapter)
    errors.ts              AppError types and ActionResult
    api.ts                 Route Handler helpers and error wrapper
    logger.ts              Structured logger
    validation/            Zod schemas shared by forms (browser) and services (server)
  proxy.ts                 Clerk middleware (Next.js 16 name for middleware.ts)
  server/                  Business logic, one folder per domain
    auth/                  Session → AuthContext, permissions, guards, Clerk adapter and sync
    workspaces/            Client workspaces
    websites/              Websites and their business/brand profile
    dashboard/             Dashboard overview queries
    members/               Team members and roles
    audit/                 Audit log
    workflows/             WorkflowRun tracking: enqueue, status transitions, queries
    pages/                 Pages and versions (idempotent per workflow run)
    ai/                    AI provider interface, OpenAI implementation, pricing
    content/               Content brief, prompts, output schema, validation, generation
    usage/                 Usage ledger and summaries
    billing/               Plans, subscriptions, enforcement, billing providers (manual, Stripe)
  inngest/                 Background jobs: client, events, defineWorkflow, workflows, registry
    health/                Health checks
  generated/prisma/        Generated Prisma client (git-ignored)

tests/
  integration/             Tests against a real test database
  helpers/                 Test DB client, reset helper, factories
  setup/                   Vitest global setup (creates and migrates the test DB)
vitest.config.mts
```

### Conventions

- **Forms** use `useActionForm` (`src/hooks`): controlled values, instant validation with the same Zod schema the server uses, and per-field errors returned by the Server Action. Server Actions are thin: `runAuthedAction` + a service call.
- **Pages with an ID in the URL** load through the service and wrap it in `orNotFound()`, so a missing record, or one belonging to another organisation, shows the segment's `not-found.tsx`.

- **Routes stay thin.** Pages and Route Handlers call into `src/server/<domain>`. Business logic and database access live there, never in components.
- **Server-only code** (`lib/env.ts`, `lib/db.ts`, `server/**`) imports `server-only`, so accidentally importing it into a client component fails the build.
- **Navigation** is defined once in `src/config/navigation.ts`. The sidebar, breadcrumbs and page titles all read from it.
- **New feature areas** get a `src/server/<domain>/` folder for logic and a `src/app/(app)/dashboard/<section>/` folder for UI.
- **shadcn/ui** components are added with `npx shadcn@latest add <name>`. This project uses the Base UI variant, so compose with the `render` prop (e.g. `<Button render={<Link href="/x" />} nativeButton={false}>`) rather than `asChild`.

## Authentication & authorization

[Clerk](https://clerk.com) handles identity: sign-up, sign-in, sign-out, profiles, organisations and invitations. Our database decides what people can do.

### Setup

1. Create a Clerk application and **enable Organizations** (Configure → Organizations).
2. Copy the API keys into `.env` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
3. Optional but recommended: add a webhook endpoint at `https://<your-domain>/api/webhooks/clerk` subscribed to `user.*`, `organization.*` and `organizationMembership.*`, and put its signing secret in `CLERK_WEBHOOK_SIGNING_SECRET`. For local development, use a tunnel such as ngrok. Without webhooks the app still works: users, organisations and memberships are created the first time someone signs in.

Every app route except `/api/health` needs the Clerk keys. Without them, requests fail with a "Clerk keys are missing" error.

### How a request is authorized

```
proxy.ts            signed-out visitors on /dashboard or /onboarding → /sign-in   (convenience only)
   │
guards.ts           requirePageAuth / runAuthedAction / withAuth
   │                  → getAuthContext(): verified Clerk session → our membership → AuthContext
   │                  → optional up-front permission check
   │
services            authorize(ctx, "permission") + every query filtered by ctx.organizationId
```

- **The organisation always comes from the verified session**, specifically the user's active Clerk organisation, matched against our `memberships` table. Request bodies, form fields and URLs are never used to choose the tenant. Records from another organisation return 404, so their existence isn't revealed.
- **If a membership isn't in our database yet**, it's confirmed with the Clerk API before access is granted. The session token alone isn't trusted, because it can outlive a removed membership.
- **Services authorize themselves.** Each service function takes an `AuthContext` and checks its own permission, so forgetting a guard can't skip authorization. Services never import Clerk; only `src/server/auth/clerk.ts` does.
- Failures: not signed in → 401 (API) or redirect to `/sign-in` (pages); no organisation, or not a member → 403 or redirect to `/onboarding`; missing permission → 403.

### Roles

| Permission | Owner | Admin | Editor | Viewer |
| --- | :-: | :-: | :-: | :-: |
| Manage organization, billing, members | ✓ | | | |
| Manage client workspaces and websites | ✓ | ✓ | | |
| Approve and publish content | ✓ | ✓ | | |
| Create, edit and generate content; submit for approval | ✓ | ✓ | ✓ | |
| View content and analytics | ✓ | ✓ | ✓ | ✓ |

The policy lives in `src/server/auth/permissions.ts`, and a test pins the whole matrix. Clerk only knows "admin" and "member": Clerk admins are our **Owners** (so only owners can invite people or change organisation settings in Clerk's UI), and everyone else joins as a **Viewer** and is promoted on the Settings page. Changing someone to or from Owner updates Clerk too. An organisation always keeps at least one owner.

When an organisation is deleted in Clerk, it's **unlinked** rather than deleted: nobody can reach it any more, but its data isn't destroyed by a single webhook.

## SEO opportunities

Keywords belong to a website. An **opportunity** is a proposed page: keywords grouped under a **page template**, with everything a writer needs.

| Question | Where it's answered |
| --- | --- |
| What is the page about? | Template inputs (e.g. service + location), title, angle, primary keyword |
| Who is it for? | Target audience (pre-filled from the website profile) |
| What search intent does it serve? | Intent: informational, navigational, commercial or transactional |
| What information is needed? | Checklist, pre-filled from the template and editable |
| Which website does it belong to? | `website_id`, enforced by composite foreign keys |

- **Keywords** can be added one at a time or imported from CSV (up to 2,000 per file). The importer recognises column names from Google Keyword Planner, Ahrefs, Semrush and Search Console, and previews the result in the browser before anything is saved. Re-importing updates metrics but never erases a value with a blank.
- **Grouping:** keywords are grouped through `opportunity_keywords`, with one primary keyword per opportunity. Foreign keys through `website_id` make it impossible to group a keyword from another website.
- **Service + Location combinations:** the combinations page creates one opportunity per service × location pair, from the website profile or a custom list. Pairs that already exist are skipped.
- **Duplicates:** each opportunity has a de-duplication key (template + normalised inputs), unique per website, so "Plumbing in Austin" can't be proposed twice. "A vs B" and "B vs A" count as the same comparison.
- **Prioritising:** opportunities sort by manual priority (High / Medium / Low), then by an automatic **score** from 0 to 100. The score gives up to 60 points for combined search volume (on a log scale) and up to 40 for ease of ranking (100 − difficulty). It's recalculated whenever keyword metrics change.
- **Status:** Open → Accepted → In progress → Completed, with Dismiss and Reopen; see `src/lib/opportunities/status.ts`. Completed opportunities are locked until reopened.
- **Permissions:** everyone can view. Editors and above add keywords and create or edit opportunities. Status and priority are decided by Admins and Owners, and a priority sent by an Editor is ignored.

### Page templates

Templates live in code, in `src/lib/page-templates/`, not in the database, so a new template needs no migration. Each one defines its form fields, a Zod schema for its inputs, title and slug patterns, an identity function for duplicate detection, a default information checklist and a section outline (for content generation later).

To add a template: copy `service-location.ts`, give it a new `key`, and add it to `PAGE_TEMPLATES` in `index.ts`. The opportunity form, filters and validation pick it up automatically, and `tests/unit/page-templates.test.ts` checks it's consistent. Keys are stored on opportunities, so never rename or remove a key that's in use; bump `version` if its inputs change.

## Background jobs (Inngest)

Long-running work (page generation, validation, WordPress publishing, SEO syncs, scheduled refreshes) runs in background workflows on [Inngest](https://www.inngest.com) (SDK v4), never inside a request. A request records a `WorkflowRun`, sends an event and returns the run ID at once. The browser then follows the run's status.

```
action / route ──► enqueueWorkflow()  ──► WorkflowRun (QUEUED) + event { workflowRunId, organizationId }
                                                      │
Inngest ──► /api/inngest ──► defineWorkflow(...)  ────┤  RUNNING → step progress → SUCCEEDED
                                 │ (after last retry) └► onFailure → FAILED + error details
browser ◄── GET /api/workflow-runs/:id  (polled by useWorkflowRun / <WorkflowRunTracker>)
```

### Running locally

```bash
npm run dev            # the app
npm run inngest:dev    # Inngest dev server and dashboard at http://localhost:8288
npm run workflows:verify   # optional: end-to-end check of queueing, retries and failures
```

`INNGEST_DEV=1` (in `.env`) points the SDK at the dev server; SDK v4 defaults to cloud mode without it. If the app isn't on port 3000, run `npx inngest-cli dev -u http://localhost:<port>/api/inngest`. In production, remove `INNGEST_DEV` and set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`.

> After a schema change (`npm run db:migrate`), **restart `npm run dev`**. The Prisma client is cached across hot reloads, so a running dev server keeps the old schema.

### Writing a workflow

1. Define its event in `src/inngest/events.ts`: `workflowEnvelope.extend({...})`, with IDs only.
2. Write it with `defineWorkflow` (see `src/inngest/workflows/system-test.ts`) and register it in `src/inngest/functions.ts`.
3. Start it from a service with `enqueueWorkflow(actor, { type, input, event, idempotencyKey })` (see `src/server/workflows/system-test.ts`).

`defineWorkflow` handles the rest:

| Concern | How |
| --- | --- |
| Status tracking | The run moves QUEUED → RUNNING → SUCCEEDED / FAILED, with current step, progress and highest attempt. Updates are guarded: a finished run never changes again. |
| Retries | Each `step.run` retries independently (default 3, with backoff). Completed steps are never re-run; their saved results are reused. |
| Failure handling | After the last retry, `onFailure` records the error on the run. Permanent errors (validation, not found, forbidden) become `NonRetriableError` and skip retries. A cron job (`workflow-maintenance`, every 15 minutes) fails runs that never started or stopped responding, such as after a timeout. |
| Idempotency | **Requests:** `idempotencyKey` returns the existing run instead of starting a duplicate, unless that run failed. **Events:** the event ID is the run ID, so Inngest ignores re-sends for 24 hours. **Function:** idempotency on `workflowRunId`. **Writes:** must be safe to repeat, e.g. `createPageVersionForRun` creates at most one page version per run, backed by a unique index. |
| Fairness | Concurrency is limited per organisation (default 5). |
| Timeouts | A run must start within 1 hour and finish within its `timeout` (default 30 minutes). |
| Logging | Start, step failures, success and final failure are logged with run context through the app logger (JSON in production). |

Rules for workflow code: every side effect goes inside `step.run`; each step must be safe to run twice; step names are unique per run; step results must be JSON. Scheduled work (e.g. content refreshes) is a cron function that **enqueues** one run per item rather than doing the work itself; see `workflow-maintenance`.

The **Activity** page lists recent runs and refreshes itself while any are active. Admins and owners can start a test job there in four scenarios: succeed, fail once then recover, fail every attempt, or fail permanently.

## AI content generation

"Generate page" on an accepted opportunity runs the `page-generation` workflow in the background and saves a **draft** `PageVersion`. Nothing is published automatically.

```
load context ─► brief ─► AI (structured output) ─► validate ─┬─► save PageVersion + usage
(website, opportunity,                  ▲                    │
 template, approved facts,              └── one retry with ──┘ (if validation fails)
 link candidates)                           specific feedback
```

| Layer | Where | Knows about |
| --- | --- | --- |
| Provider | `src/server/ai/` | OpenAI only. `AiProvider` interface, OpenAI implementation (Responses API + strict structured outputs), error mapping, pricing |
| Content | `src/server/content/` | Brief, prompts (`prompts/`), output schema, validation, generation loop. No vendor SDK, no database in the core |
| Workflow | `src/inngest/workflows/page-generation.ts` | Orchestration, usage recording, saving |

**Output.** Each version contains an SEO title, meta description, slug, H1, sections, main content (Markdown), FAQs where the template has one, suggested internal links, JSON-LD structured data and research sources. It also records validation warnings and missing information.

**Accuracy safeguards:**
- The model may only state specific facts (prices, credentials, numbers, contact details) that appear in the website's **approved facts** or business description. Anything else becomes an `[ADD: …]` placeholder and is listed under missing information.
- Internal links must point to the site's known pages. Sources must come from the brief, so the model can't invent URLs; until a research module supplies sources, none are cited. JSON-LD must parse.
- The brief is sent as JSON data, separate from the instructions, so text in a client's profile can't steer the model.

**Validation.**
- **The schema:** Zod is enforced natively by OpenAI's structured outputs and parsed again by the SDK.
- **Quality checks** (`validate.ts`): **errors** (missing H1, too few sections, far too short, missing FAQ) trigger one corrective retry, then a permanent failure. **Warnings** (lengths, keyword placement, placeholders) are saved for the editor.

**Errors.** Rate limits, timeouts and 5xx errors are retried (the SDK retries twice quickly, then the workflow step retries with backoff). A bad key, refused content or invalid requests fail immediately with a clear message.

**Usage and limits.**
- **Ledger:** every AI call records input and output tokens and estimated cost in `usage_ledger`, including calls that failed validation (they were billed). Keys are per run, attempt and call, so retries never double-count.
- **Limits:** the organisation's plan limits pages, estimated AI cost and tokens per billing period. They're checked when generation is requested and again right before the AI call (see [Usage & billing](#usage--billing)).
- **Pricing:** prices are in `src/server/ai/pricing.ts`. A model missing from that table records cost as unknown rather than guessing.

**Retry safety.** A completed generation step is never re-run, so you never pay twice. Saving creates at most one version per run, and regenerating adds a new version to the same page.

**Try it.** Set `OPENAI_API_KEY`, then run `npm run content:try` to generate a sample page without touching the database. It prints the output and cost. All automated tests use a mocked provider.

Prompts are versioned (`PROMPT_VERSION`), and the version, model, token usage, cost and a brief fingerprint are stored with every generated version.

## Page editor and review

Pages live under **Pages** (`/dashboard/pages`), with tabs per status; "Needs review" is the approval queue. Each page shows a search preview, a reader preview, the review checklist and its full version history. The editor (`/pages/[id]/edit`) covers the SEO title, meta description (with live length guidance), slug, H1, sections (add, reorder, remove, Markdown) and FAQs. It also has a live preview, a placeholder checklist, Ctrl/⌘+S to save, and a warning before leaving with unsaved changes.

### Lifecycle

```
DRAFT ──submit──► REVIEW_REQUIRED ──approve──► APPROVED ──► PUBLISHING ──► PUBLISHED
  ▲                    │ request changes                         └──► FAILED
  └────────────────────┘
editing or restoring any editable page ──► DRAFT        regenerating ──► GENERATING ──► DRAFT | FAILED
```

The table is in `src/lib/pages/lifecycle.ts`, and every change goes through `page-lifecycle.service.ts`. That service locks the page row, checks the transition and records an audit event. GENERATING and PUBLISHING belong to background jobs: people can't edit, submit or approve a page while a job is working on it. If a generation job ends without updating its page, the scheduled maintenance job moves the page to FAILED.

| Rule | How |
| --- | --- |
| **History is preserved** | Versions are never modified. Every save, and every restore of an old version, creates a new version. |
| **No accidental overwrites** | A save names the version it started from (`baseVersionId`). If anyone saved since, it's refused with a conflict and the editor keeps your changes on screen. Concurrent saves are serialised by a row lock, so exactly one wins. |
| **Approval belongs to a version** | Submit, approve and request changes all name the version the user is looking at, and fail if it's no longer current. Approval records `approvedVersionId`, the approver and the time. Editing afterwards creates a new draft that needs approval again; the approved version stays recorded for publishing. |
| **Nothing goes out half-written** | Pages with `[ADD: …]` placeholders can't be submitted or approved. |
| **Roles** | Editors edit and submit. Admins and owners approve or request changes (with a required note). Viewers can view only. |
| **Audit log** | Edited, version restored, submitted, approved, changes requested; also generation started, generated and generation failed (as system actions). |

FAQ structured data is rebuilt from the FAQs on every save, so it always matches the page.

## Quality checks

Every page version gets a **deterministic quality report**: code-based checks in `src/lib/quality/`, with no AI judgement and no model-generated score. The report is created after generation, after every editor save or restore, and fresh again at submission and approval (other pages can change in the meantime). It's stored on the version (`quality_report`, `quality_status`) and shown on the page view, with a "Re-run" button.

| Check | Fails when | Warns when |
| --- | --- | --- |
| Required content | Missing title, meta, slug or H1; empty sections; under 60% of the word target | Below the word target |
| SEO title | Empty, under 20 or over 70 characters | Outside 30–60; primary keyword missing |
| Meta description | Empty, under 70 or over 180 characters | Outside 120–160; repeats the title |
| URL slug | Invalid format or over 75 characters | Long, repeated words, no keyword |
| Heading structure | Headings inside section text; first section is H3 | Duplicate headings, under two H2s, keyword not in H1 |
| Canonical URL | Invalid, wrong domain, query string, or another page on the site has the same URL; an override that points off-site, loops back or chains through another page | http instead of https; an override to a URL we don't know exists |
| JSON-LD | Missing `@context`, `@type` or required properties; empty values; page/item/`@id` URLs off the site; breadcrumb positions out of order; FAQ markup that doesn't match the visible FAQs | FAQs without FAQPage markup; types that can't get rich results as they stand (LocalBusiness without address, Product without offers…); duplicate blocks |
| Business information | `[ADD: …]` placeholders; location missing from title and H1 (local pages); alternatives not covered (comparisons) | Business name absent; location rarely mentioned |
| Duplicate content | 75%+ overlap (5-word shingles) with another page on the same website, or an identical title | 45%+ overlap, the same meta description, repeated paragraphs. Pages consolidated by a canonical (either direction) don't count as duplicates. |
| Internal links | Links to other domains or to the page itself | Unknown targets, generic or unrelated anchor text, no links |
| Unsupported claims | Prices, percentages, phone numbers, emails, founding years, experience, customer counts or ratings not in the approved facts (also inside JSON-LD) | Credentials, guarantees, availability or superlatives that the facts don't back |
| Research references | "Studies show…"-style claims with no sources; invalid source URLs | Comparison pages without sources |

**Outcome:** *blocked* (any failure: can't be submitted or approved), *needs attention* (warnings only) or *ready for review*. Never "approved": the report always says human review is required, and the approval audit event records the quality status and warnings the reviewer approved against. Duplicate and URL checks only compare pages on the same website.

Claim detection is pattern-based and conservative. It catches the facts AI most often invents, but it can't understand every sentence, which is why review is mandatory.

**Publishing policy** (`src/server/pages/publish-policy.ts`, used by the publishing module): the current version must be the approved one (`REQUIRE_HUMAN_APPROVAL`, on by default), and it must not fail quality checks. Turning off the approval requirement never bypasses failing checks.

## WordPress publishing

Approved pages are published to the client's WordPress site through the WordPress REST API (`wp/v2`), authenticated with an **Application Password**.

### Connecting a site (website page → WordPress)

1. In WordPress, create a dedicated user with the **Editor** role (or Author, for posts). Don't use an administrator.
2. As that user: Users → Profile → Application Passwords → add "Rankwell".
3. Paste the site URL, username and Application Password. Ordinary account passwords are rejected.

The app verifies before saving:
- the REST API is reachable (pretty permalinks or `?rest_route=`)
- the credentials work
- the user has exactly the capabilities needed (`edit_pages`, `publish_pages`, `edit_published_pages`, or the post equivalents)

It warns if the user is an administrator, if WordPress would strip JSON-LD for this user, and if no SEO plugin (Yoast or Rank Math) exposes title and description fields over REST. Only admins and owners can connect, verify or disconnect.

### Credential security

- Encrypted with AES-256-GCM (`CREDENTIALS_ENCRYPTION_KEY`, from your secret manager in production) and bound to the organisation, website and provider, so a ciphertext moved to another row won't decrypt. Key rotation is supported (`…_KEY_PREVIOUS`, `…_KEY_VERSION`).
- Decrypted only inside the workflow step that calls WordPress. Never returned to the browser, logged, written to the audit log or stored in workflow step results (tested).
- Every request is checked against private and internal addresses (SSRF protection), including every redirect hop; writes never follow redirects. `WORDPRESS_ALLOW_PRIVATE_HOSTS=true` exists only for local development.

### Publishing (page view → WordPress)

**Send as draft** creates or updates a WordPress draft. The page stays Approved; this is for previewing in the client's theme. **Publish** makes it live: the page becomes Published and the post ID, URL and published version are stored. Both require the publish policy: the current version is the approved one, its quality checks pass, and the user is an admin or owner. The page is locked (Publishing) while the `page-publish` workflow runs.

| Concern | How |
| --- | --- |
| Duplicate posts | An existing post (`page.externalId`) is updated. Before creating, the job looks up the slug and adopts a post carrying this page's marker comment (left by an attempt whose response was lost). The post ID is saved as soon as the post exists. |
| Someone else's page | A post with the same slug that the app didn't create is never overwritten; the job fails with an explanation. |
| Taking a live page offline | Sending a draft over a live post is refused. |
| Failures | Network errors, timeouts, 5xx and 429 are retried with backoff. Bad credentials (the connection is flagged), missing capabilities, conflicts and rejected data fail at once. After the last attempt the page becomes Failed with the reason, and it can be published again. |
| Records | One `publish_records` row per attempt (unique per run), plus audit events for publish requested, published, draft synced and publish failed. When a page goes live, its opportunity is marked completed. |

**Content:**
- **Body:** Markdown is converted to HTML with raw HTML escaped. The H1 becomes the WordPress title.
- **Structured data:** JSON-LD is included only if the user can post unfiltered HTML (otherwise WordPress would show it as text).
- **SEO fields:** the SEO title and description go into Yoast or Rank Math fields when they're available. For posts, the meta description is also sent as the excerpt.

### Testing

- **Automated tests:** they use an in-memory WordPress (`tests/helpers/fake-wordpress.ts`) with auth, capabilities, slug de-duplication, both permalink styles and injected failures, including a lost response after a successful create.
- **Real staging check:** `npm run wordpress:verify` (with `WP_URL`, `WP_USER`, `WP_APP_PASSWORD`) runs the real services against a staging site: connect, draft, lost-response retry, publish, update, foreign-post protection. It passes against WordPress 6.

## Internal linking

The **Internal links** card on each page finds related pages on the same website and suggests links with anchor text and a placement. Nothing is inserted until a person picks the suggestions to apply. The engine (`src/lib/linking/engine.ts`) is pure, deterministic code.

**Relevance (0–1).** Suggestions below 0.3 are dropped as irrelevant:

| Signal | Weight |
| --- | --- |
| The source already mentions the target's keyword or topic phrase | +0.45 |
| Topical similarity (TF-IDF cosine over the site's own pages) | up to +0.40 |
| Keyword overlap between the two pages | up to +0.20 |
| Template relationship: same service in another location, or another service in the same location | +0.15 |
| Suggested by the AI during generation | +0.10 |

**Anchors** come from text already in the page: the target's keyword, "service in location", the place name for sibling pages, or comparison and use-case phrases. The source's own capitalisation is kept. Anchors are never taken from headings, existing links, `[ADD: …]` placeholders or generic phrases ("click here"). A relevant page that isn't mentioned yet is listed for a manual edit.

**Limits:**
- a link budget by length (2–8; about one link per 250 words), with links already on the page counting against it
- one link per target
- at most one new link per paragraph, and two per section

**Broken links:**
- **Only live targets can be inserted.** Links point to pages the app has published; other targets are suggested but can't be applied yet.
- **Links are stored by page ID, not URL,** so the current live URL is used when a link is inserted.
- **Refresh flags problems.** It marks existing links whose target is no longer live as broken.

**Relationships** live in `internal_links`, one row per source → target pair: suggested, applied (inserted, or found in the content), rejected (never suggested again; can be undone) or broken. Composite foreign keys guarantee both pages belong to the same website. The card also lists pages that link *to* this page.

**Applying** the chosen suggestions creates a new page version through the editor (so it needs approval again before publishing), re-finding each anchor in the current text, and is recorded in the audit log. It's refused against an outdated version or an unpublished target. Viewers can review; editors and above can refresh, apply and reject.

## Entities, structured data and canonical URLs

**Entities** (`src/lib/entities/extract.ts`) are extracted in code, with no AI: the template inputs (service, location, subject, alternatives, use case, persona), the website's services, locations and business name where the page mentions them, the primary keyword, and capitalised names the page repeats mid-sentence. Each has a type, a role (main subject, covered, mentioned) and a mention count. The page view lists them.

**Structured data** (`src/lib/schema/`) is built from the page, the business profile and the entities, so it always matches the visible content: Organization, WebSite, WebPage (with `about` and `mentions`), BreadcrumbList, Service (service pages: provider, `areaServed`, audience) and FAQPage, linked by `@id`. AI-written JSON-LD is kept only for other types (LocalBusiness, Product, Article) and validated like the rest. Nothing is invented: properties without a source are left out. Quality checks, the page view and WordPress publishing all use the same built markup.

**Canonical URLs** (`src/lib/seo/canonical.ts`, `src/server/seo/canonical.service.ts`): every page is its own canonical unless an editor points it at another URL on the same site, typically the original of a near-duplicate (the page view lists similar pages with **Use as canonical**). Overrides must stay on the website's domain, can't have a query string, and can't form loops or chains. Publishing writes the override to the Yoast SEO or Rank Math canonical field (empty clears it). If the WordPress connection has no canonical field, a page with an override can't be published, rather than going live with the wrong canonical.

## Google Search Console

### Setup

In Google Cloud, enable the **Google Search Console API** and create an OAuth client (Web application) with the redirect URI `<NEXT_PUBLIC_APP_URL>/api/integrations/google/callback`. Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. Until then, the website page says Search Console isn't configured.

### Connecting (website page → Google Search Console)

An admin or owner signs in with Google and picks one of the Search Console properties that account can access. Unverified properties are excluded, and the one matching the website's domain is suggested.

- **Least privilege:** only the read-only scope `webmasters.readonly` (plus `openid email` to show the connected account) is requested.
- **CSRF protection:** the OAuth `state` is HMAC-signed, expires after 10 minutes, and is bound to an httpOnly cookie, the signed-in user and the organisation. The callback also requires that the user still has `websites:manage`.
- **Tokens:** the refresh token is encrypted (same scheme as WordPress credentials). Access tokens are fetched when needed, never stored and never sent to the browser.
- **Disconnecting** revokes the token at Google and deletes it. Already imported data is kept.
- **Expired or revoked access:** Google's `invalid_grant` or a 401 marks the connection **Expired**, stops syncs and shows "Reconnect". If the account loses access to the property, the connection is marked **Needs attention**.

### Synchronisation

Syncs run in the `search-console-sync` workflow: daily at 06:00 UTC for every connected website, or with **Sync now**.

- **Range:** a 90-day backfill on first sync. After that, new days plus a 3-day overlap, because Google revises recent days. It stops 3 days back and requests `dataState: final`, so stored numbers don't change later.
- **Granularity:** stored per day in `performance_snapshots` as site totals (`page_url = ""`), per page, and page + query (the top 25k rows per week). Rows are linked to our pages (by published URL) and tracked keywords (by query).
- **No duplicates:** rows are upserted on `(website, source, date, page_url, query)`. Re-running a sync or retrying a step updates rows instead of duplicating them.
- **Quotas:** a few large requests (25,000 rows each), a cap on page requests per week, one sync per organisation at a time, at most one manual sync per website every 15 minutes, and quota or 429 errors retried later with backoff.

### Indexation monitoring

The `index-inspection` workflow asks Search Console's **URL Inspection API** whether Google has each live page (published, on the website's own domain, inside the selected property). It runs daily at 07:00 UTC for every connected website, or with **Check now** (website page: all due pages; page view: that page, synchronously).

- **Which pages:** never-checked pages first, then the oldest checks. Indexed pages are re-checked after 7 days, pages that aren't indexed (or failed to inspect) after 2.
- **What's stored:** every result in `index_inspections` (history: verdict, coverage state, robots/fetch/indexing states, last crawl, Google's and the page's declared canonical, sitemaps, link to the inspection), and the latest state on the page (`index_state`, `index_checked_at`).
- **Diagnosis** (`src/lib/indexing/diagnose.ts`, deterministic): noindex (meta or header), robots.txt, fetch errors (404, soft 404, 5xx, redirects), "discovered/crawled – not indexed" with specific suggestions, Google choosing a different canonical, the live page declaring a different canonical (republish), and no sitemap. A page whose canonical points elsewhere is expected to stay out of the index.
- **Quotas:** Google allows about 2,000 inspections a day per property. A run inspects at most 200 pages in batches of 20, one check per organisation at a time, manual page checks are rate-limited (30 per 10 minutes per organisation), and quota errors are retried later. A rejected URL is recorded as *Unknown* without stopping the run; expired access marks the connection for reconnecting.
- **Retry safety:** a retried batch skips pages the same run already inspected, so history never gets duplicates.

The website page shows index coverage (indexed of live pages, and pages needing attention); each published page has an Indexing card with the diagnosis and history.

### Dashboard (Analytics)

The dashboard is filtered by website and period (7, 28 or 90 days). It shows:
- **Headline numbers:** published pages (and how many have no search data), clicks, impressions, CTR and average position (impression-weighted, as in Search Console), each compared with the previous period.
- **Charts:** separate clicks and impressions charts (no dual axis), each with a crosshair tooltip, keyboard reading and a table view.
- **Pages that may need improvement**, from deterministic rules in `src/lib/analytics/recommendations.ts`: clicks dropped 30% or more, seen often but rarely clicked, just off page one (position 8–20), and published 14+ days without search data.
- **Tables:** top pages and top queries.

Published pages also show their own 28-day performance and top queries.

**Data honesty.** The dashboard states what's available (performance data, with a 2–3 day delay). Indexing status comes from URL Inspection (below), never from missing performance data. A page without data is described as possibly new, not indexed or not appearing in results; never as "not indexed". Query details exclude queries Google anonymises. All figures are past performance, with no promise of rankings or traffic.

**Testing.** The automated tests use a fake Google (`tests/helpers/fake-google.ts`) covering OAuth, the sites list, Search Analytics with grouping and pagination, and injected expired, forbidden and quota errors. A real Google account hasn't been connected in development.

## Usage & billing

Usage tracking, plans and subscriptions. The payment provider sits behind an interface and is **off by default** (`BILLING_PROVIDER=manual`) until it's confirmed for the business's country (see below).

**Usage ledger** (`usage_ledger`, append-only, one idempotency key per entry so retries never double-count):

| Meter | Recorded when | Key |
| --- | --- | --- |
| `AI_REQUEST` | every AI provider call, including ones whose output failed validation | run, attempt and call |
| `AI_INPUT_TOKENS`, `AI_OUTPUT_TOKENS` | same, with estimated cost from `src/server/ai/pricing.ts` | run, attempt and call |
| `PAGE_GENERATED` | a generated version is saved | run |
| `PAGE_PUBLISHED` | a version goes live on WordPress | page version |

Entries carry the client workspace, so usage can be broken down per client (for re-billing). Generation *requests* are counted from workflow runs (including failed ones). Active websites and team members are counted live.

**Summaries:** `getUsageSummary` returns totals for the current period, active websites, members, the plan's limits and the subscription's access state; `getUsageBreakdown` adds per-client and per-day figures. The dashboard shows usage against limits to everyone; **Settings → Billing** (owners only) shows the plan, status, per-client usage, daily AI cost and the plans.

**Plans** live in the `plans` table, not in code. `src/config/plan-defaults.ts` is the only file with prices (Starter $19, Growth $59, Agency $149: pricing hypotheses) and is copied to the database by `npm run plans:seed` (or automatically on first use of an empty database). Change a price or limit by editing the row; it takes effect at once. A test fails if a price literal appears anywhere else in `src/`. Limits are per period, and `NULL` means unlimited:

| Plan | Active websites | Generated pages | Estimated AI cost | AI tokens |
| --- | --- | --- | --- | --- |
| Starter | 1 | 10 | $5 | 1M |
| Growth | 5 | 50 | $25 | 5M |
| Agency | 20 | 200 | $100 | 20M |

With online payments, the amount actually charged is the provider's Price (`providerPriceIds`), so change both together.

**Subscriptions** (`subscriptions`, one per organisation): a new organisation starts a 14-day trial of `BILLING_DEFAULT_PLAN` on first use. Statuses mirror the providers': `TRIALING`, `ACTIVE`, `PAST_DUE`, `UNPAID`, `INCOMPLETE`, `PAUSED`, `CANCELED`. Usage is counted over the subscription's current period (the trial, or the provider's billing period), falling back to the calendar month (UTC).

**Enforcement** (`src/server/billing/entitlements.service.ts`):
- *Generation* needs a status that allows AI: trial (until it ends), active, or past due within the grace period (`BILLING_PAST_DUE_GRACE_DAYS`, default 7). Otherwise it fails with 402 `PAYMENT_REQUIRED`. Hitting a page, cost or token limit gives 429 `QUOTA_EXCEEDED`. Runs already in flight can finish, so a period can end slightly over a limit.
- *Active websites* are capped by the plan when creating or reactivating a website. A per-organisation advisory lock stops concurrent requests from slipping past. Paused and archived websites don't count, but they can't generate content.
- Billing never blocks reading, editing, reviewing or publishing existing content. Team size isn't limited (Clerk manages invitations).

**Billing providers** (`src/server/billing/providers/`): an interface with `createCheckoutSession`, `createPortalSession` and `parseWebhook`. Payment pages are hosted by the provider, so card data never touches the app.
- `manual` (default): no checkout; an operator assigns plans with `npm run billing:set-plan` (e.g. after a bank transfer).
- `stripe`: Checkout in subscription mode (tagged with the organisation), the Customer Portal for plan changes, payment methods, invoices and cancellation, and webhooks at `/api/webhooks/billing`. Configure it like this:
  1. Create a Product and a monthly Price per plan, then run `npm run plans:seed -- --price starter=price_… --price growth=price_… --price agency=price_…`.
  2. Add a webhook endpoint for `checkout.session.completed` and `customer.subscription.*`, and set `STRIPE_WEBHOOK_SECRET`.
  3. Enable the Customer Portal (plan switching between the three Prices), set `STRIPE_SECRET_KEY` (preferably a restricted key) and `BILLING_PROVIDER=stripe`.

  Webhooks are verified against the raw body. The current subscription is fetched from Stripe on every event (so out-of-order delivery doesn't matter) and each event ID is applied once (`billing_events`). Billing periods are read from subscription items, as required since API version 2025-03-31; the SDK pins `2026-11-18.endive`. Status and plan changes are written to the audit log.

**Regional support (checked 29 Nov 2026; confirm before going live):**
- *Stripe* opens accounts self-serve for businesses in the US, UK, EU, Canada, Australia, the UAE and other listed countries ([stripe.com/global](https://stripe.com/global)).
  - India is invite-only ("preview"). Indian cards and UPI on recurring payments need RBI e-mandates, which Stripe handles for Subscriptions.
  - Nigeria, Ghana, Kenya and South Africa are served through Paystack (owned by Stripe), not Stripe accounts.
  - Uganda, Tanzania and Rwanda aren't supported.
  - Stripe can't pay sales revenue out to banks in those African countries. The usual route is a US company (e.g. Stripe Atlas) with a US bank account.
- *Alternatives if Stripe doesn't fit:*
  - Paddle: a merchant of record, open to most countries outside a blocklist. Fee 5% + 50¢; pays out by wire or Payoneer.
  - Paystack: merchants in NG, GH, ZA, KE or CI. USD settlement only for Kenya and Nigeria.
  - Flutterwave: broader African coverage, including Uganda. Card subscriptions; USD support for plans not confirmed.
  - Lemon Squeezy is closing to new sellers and stops processing on 31 Mar 2027.
  - Stripe Managed Payments (merchant of record) isn't available to African or Indian businesses.

  Each would be a new `BillingProvider` implementation; nothing else changes.

## Database design

The schema lives in [`prisma/schema.prisma`](prisma/schema.prisma).

```
User ──< Membership >── Organization                 (users are global; access is via membership)
                           │
                           ├──< ClientWorkspace ──< Website ──┬──< Keyword
                           │          └──< PageTemplate        ├──< SeoOpportunity
                           │                                   ├──< Page ──< PageVersion
                           │                                   │     └──< PublishRecord >── PageVersion
                           │                                   ├──< IntegrationCredential
                           │                                   └──< PerformanceSnapshot
                           ├──< WorkflowRun
                           ├──< UsageLedger   (append-only)
                           └──< AuditEvent    (append-only)
```

**Tenant isolation is enforced by the database, not just by queries.** Every tenant-owned table has an `organization_id`. Required links to a parent use a *composite* foreign key, `(organization_id, website_id) → websites(organization_id, id)`, so it's impossible to store a page, keyword or version that points at another agency's data, even through a bug. Optional links (page → template, opportunity → keyword…) use ordinary foreign keys with `ON DELETE SET NULL`, because a composite key can't null just one column. The service layer must check those links belong to the same organisation. Having `organization_id` on every row also makes Postgres row-level security a straightforward addition later.

**Rules for queries:** always filter by `organizationId` (taken from the signed-in session, never from the request body), and set `organizationId` on every insert.

Other decisions:

- **IDs** are UUIDv7 (`uuid(7)`, native `uuid` type). They're time-ordered, so indexes stay compact, and they don't reveal row counts. They're generated by Prisma Client; raw SQL inserts must supply them.
- **Page content is versioned.** `PageVersion` rows are immutable, numbered per page (`unique(page_id, version_number)`). `Page.currentVersionId` points at the version being worked on and `publishedVersionId` at the one that's live.
- **Publishing history** is one `PublishRecord` per attempt, including failures. A version with publish history can't be deleted on its own (`NO ACTION`), but deleting a whole page or organisation removes its history too.
- **Workflow runs** store status, current step, progress, input/output and errors, plus the Inngest run ID. An `idempotencyKey` (unique per organisation) prevents duplicate jobs.
- **Usage** is an append-only ledger. Totals are sums, and a globally unique `idempotencyKey` stops retried jobs from double-counting.
- **Performance snapshots** are daily rows keyed by `(website, source, date, page_url, query)`. Empty strings stand for "all", because NULLs never collide in a unique index, so re-syncing a day is a safe upsert.
- **Credentials** store ciphertext only, with a `keyVersion` for key rotation. Encryption happens in the application before writing.
- **Deletes:** deleting an organisation cascades to all of its data. Deleting a user keeps the history they created; references are set to NULL.
- **Timestamps** are `timestamptz`. Append-only tables have `created_at` only.

## Testing

`npm test` runs [Vitest](https://vitest.dev). The integration tests in `tests/integration/` use a real PostgreSQL database, because constraints and foreign keys can't be meaningfully mocked:

- The test database is your `DATABASE_URL` with `_test` appended (override with `TEST_DATABASE_URL`). It's created and migrated automatically; tests refuse to run against a database whose name doesn't end in `_test`.
- Every table is truncated before each test. Factories in `tests/helpers/factories.ts` build test data.
- Clerk is replaced by an in-memory fake (`tests/helpers/identity.ts`), so tests can sign in as any role, sign out, or point at another organisation without network calls. Everything after the Clerk adapter (context resolution, guards, services, routes, actions) runs for real.
- `server-only` is stubbed in tests so server modules can be imported.
- External services (OpenAI, WordPress, Google, Stripe, Inngest) are replaced by fakes or the official test engines; the scripts `wordpress:verify` and `workflows:verify` exercise real WordPress and Inngest dev servers.

**CI** (`.github/workflows/ci.yml`) runs on every push and pull request: `npm ci`, lint, type check, a migration drift check (`prisma migrate diff --exit-code`), the full test suite against PostgreSQL 17, a production build without secrets, and `npm audit` (blocking on critical advisories).

## Error handling

- **API routes:** wrap handlers in `withErrorHandling` (`src/lib/api.ts`). Throw an `AppError` (or `NotFoundError` / `ValidationError`) for expected failures and it becomes a JSON response with the matching status: `{ "error": { "code", "message", "details?" } }`. A `ZodError` becomes a 422. Anything else is logged and returned as a generic 500, so internals never leak.
- **Server Actions:** return an `ActionResult` instead of throwing for expected failures, and show the message with `useActionState`.
- **Unexpected errors** anywhere (rendering, Route Handlers, Server Actions via Next's `onRequestError` in `src/instrumentation.ts`; the API and action wrappers; workflows that fail for good) go through `reportError` in `src/lib/monitoring.ts`. See [Monitoring](#monitoring-and-error-reporting).
- **UI:** `error.tsx` boundaries at the root and dashboard level show a retry screen with the server error ID; `global-error.tsx` catches failures in the root layout; `not-found.tsx` handles 404s.

## Health check

`GET /api/health` runs at request time and checks the database with a 3-second timeout.

```json
{
  "status": "ok",
  "timestamp": "2026-11-28T21:36:02.065Z",
  "uptimeSeconds": 42,
  "checks": {
    "database": { "status": "ok", "latencyMs": 3 },
    "config": { "status": "ok", "latencyMs": 0 }
  }
}
```

In production, `config` reports how many configuration errors or warnings exist (counts only; the details are in the start-up logs).

It returns **200** when every check passes and **503** otherwise, so it can be used directly by uptime monitors. The dashboard's System status card shows the same data.

## Next.js 16 notes

This project uses **Cache Components** (`cacheComponents: true`). Anything that reads the database or request data must sit inside a `<Suspense>` boundary, or call `connection()`, so it runs at request time. See `SystemStatus` on the dashboard for the pattern. Next.js 16 differs from older versions in places (for example, error boundaries receive `retry` rather than `reset`); the docs that match the installed version are in `node_modules/next/dist/docs/`.

## Production deployment

**Architecture:** one Next.js app on Vercel (UI, API, webhooks and the Inngest endpoint), managed PostgreSQL, and Inngest Cloud to run background workflows. Clerk, OpenAI, Google and Stripe are SaaS APIs. Nothing else to host.

```
Browser ─► Vercel (Next.js) ─► PostgreSQL (Neon or other managed Postgres)
              ▲   │
   Inngest ───┘   └─► Clerk · OpenAI · WordPress sites · Google · Stripe
 (calls /api/inngest to run workflow steps; crons for the Search Console sync and index checks)
```

### 1. Database (managed PostgreSQL)

1. Create a PostgreSQL 16+ database (Neon recommended, it has a Vercel integration) in the **same region** as your Vercel functions (Vercel → Settings → Functions → Region).
2. Set `DATABASE_URL` to the **pooled** connection string (Neon: the `-pooler` host) with `?sslmode=require`; the app uses it at runtime.
3. Set `DIRECT_DATABASE_URL` to the **direct** connection string; Prisma migrations use it (poolers don't support them).
4. Turn on automatic backups / point-in-time restore in the provider.

### 2. Migrations

- Production deployments apply pending migrations automatically: `vercel.json` sets the build command to `npm run vercel-build`, which (production only) checks the configuration, runs `prisma migrate deploy`, creates any missing default plans and then builds. A failed migration fails the deployment and the previous version keeps serving.
- Preview deployments don't migrate unless `MIGRATE_ON_BUILD=true` is set for the Preview environment, which you should only do when previews have **their own database** (e.g. Neon branch per preview). Never give previews the production database.
- Migrations run *before* the new code receives traffic, so write them backwards compatible: add columns/tables first, start using them, and drop old ones in a later deployment. Destructive changes (dropping or renaming columns, enum values) need that two-step approach.
- Manual alternative: `DIRECT_DATABASE_URL=… npx prisma migrate deploy` from a trusted machine, then `npm run plans:seed`. Check status with `npx prisma migrate status`.
- Never run `prisma migrate dev` or `db:reset` against production.

### 3. Vercel project

1. Import the Git repository in Vercel (framework: Next.js; the build command comes from `vercel.json`). Node 22.12+ (`engines`).
2. Add the environment variables below for **Production** (and Preview, with separate values).
3. Check them before the first deploy: `vercel env pull .env.production.local --environment=production && npm run env:check -- .env.production.local` (prints names and problems, never values). The production build runs the same check and stops on errors.
4. Use Fluid compute (default for new projects). The Inngest route allows 300-second invocations (`maxDuration`), which needs a plan that permits it; on a lower limit, reduce `maxDuration` in `src/app/api/inngest/route.ts` and `checkpointing.maxRuntime` in `src/inngest/client.ts` together.
5. In GitHub, make the **CI** workflow a required status check on `main`, so only code that passes lint, types, tests and build is merged and deployed.

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL`, `DIRECT_DATABASE_URL` | Yes | Pooled and direct URLs, `sslmode=require` |
| `NEXT_PUBLIC_APP_URL` | Yes | Public `https://` URL (OAuth redirects, billing return URLs) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Yes | From the Clerk **production** instance |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Yes | Endpoint `<app>/api/webhooks/clerk` (user, organization, organizationMembership events) |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Yes | Set automatically by the Inngest Vercel integration. **Don't** set `INNGEST_DEV` |
| `CREDENTIALS_ENCRYPTION_KEY` (+ `_VERSION`) | Yes | `openssl rand -base64 32`; store a copy in your password manager, losing it means reconnecting every integration |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | For generation | Use a project key with a monthly spend limit set at OpenAI |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | For Search Console | Redirect URI `<app>/api/integrations/google/callback`; the consent screen must be published (verification for the `webmasters.readonly` scope) |
| `BILLING_PROVIDER` and Stripe keys | No | `manual` by default; see [Usage & billing](#usage--billing) |
| `ERROR_ALERT_WEBHOOK_URL` | No | Slack-compatible alert per unexpected error |
| `REQUIRE_HUMAN_APPROVAL` | No | Keep `true` |

### 4. Background workflows (Inngest)

1. Install the **Inngest Vercel integration** (or create an Inngest app and set the two keys yourself).
2. After each deployment the integration syncs the app automatically. Without it, sync manually in the Inngest dashboard with the URL `https://<app>/api/inngest`. The dashboard should list six functions: page generation, page publishing, Search Console sync, the daily Search Console sync (cron 06:00 UTC), workflow maintenance (cron every 15 minutes, fails runs stuck past their timeout) and the system test.
3. Requests to `/api/inngest` are signature-verified with `INNGEST_SIGNING_KEY` (the Clerk proxy skips this path). For key rotation, Inngest supports `INNGEST_SIGNING_KEY_FALLBACK`.
4. After the first deploy, trigger a page generation from the app and follow the run in the Inngest dashboard and on the Activity page.

Workflow reliability is built in: retries with backoff for transient errors, permanent errors fail fast, idempotency per workflow run, per-organisation concurrency limits, timeouts, and a failure handler that marks the run and page as failed (see [Background jobs](#background-jobs-inngest)).

### 5. Webhooks and OAuth redirects to register

| Service | URL |
| --- | --- |
| Clerk webhook | `https://<app>/api/webhooks/clerk` |
| Google OAuth redirect | `https://<app>/api/integrations/google/callback` |
| Stripe webhook (if enabled) | `https://<app>/api/webhooks/billing` |
| Inngest | `https://<app>/api/inngest` |

### 6. Monitoring and error reporting

- **Logs:** production logs are one JSON object per line (`level`, `message`, `time` and context), visible in Vercel → Logs. Add a Vercel Log Drain to keep them longer or send them to a log service.
- **Errors:** every unexpected error is logged once by `reportError` with `level:"error"`, a `source` (`request`, `api`, `action`, `workflow`) and a `fingerprint` that groups repeats. Set `ERROR_ALERT_WEBHOOK_URL` (e.g. a Slack incoming webhook) to be alerted; alerts contain no request data or secrets. To adopt Sentry or similar later, change only `src/lib/monitoring.ts`.
- **Uptime:** point an uptime monitor at `GET /api/health` (200 healthy, 503 if the database is unreachable or configuration has errors).
- **Workflows:** the Inngest dashboard shows runs, failures and retries (enable its failure alerts); the app's Activity page shows the same per organisation.
- **Start-up:** configuration problems are logged when a server instance starts.

### 7. Security notes

- Security headers (HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`) are set in `next.config.ts`. A Content-Security-Policy is not set yet; it needs tuning for Clerk's scripts and frames.
- Rate limits for costly or sensitive operations are in `src/config/rate-limits.ts` (PostgreSQL-backed, see [Rate limiting](#rate-limiting)). Add Vercel Firewall rules for edge-level protection if you see abusive traffic.
- `WORDPRESS_ALLOW_PRIVATE_HOSTS` is ignored when `NODE_ENV=production`.
- Known dependency advisories (Nov 2026): Inngest's own dependencies include zod 3 (a memory-exhaustion advisory fixed only in zod 4) and an OpenTelemetry chain with moderate glob/minimatch advisories. They can't be fixed without an Inngest release; requests to `/api/inngest` are signature-verified. Re-check with `npm audit --omit=dev` and upgrade Inngest when a fix ships. `effect` (Prisma CLI) is pinned to a patched 3.x through `overrides`.

### 8. First deployment checklist

1. Database created, backups on, `DATABASE_URL` + `DIRECT_DATABASE_URL` set.
2. Clerk production instance: domain, keys, webhook, organisations enabled.
3. Inngest integration installed; keys present; app synced after deploy.
4. `CREDENTIALS_ENCRYPTION_KEY` generated and backed up.
5. `npm run env:check -- .env.production.local` passes.
6. Deploy; check `GET /api/health` is 200 and the Inngest dashboard lists the functions.
7. Sign up, create an organisation, then walk the core flow: client workspace → website → keyword/opportunity → generate → review → approve → publish to a WordPress **staging** site.
8. Set up the uptime monitor, alerts webhook and Inngest failure alerts.

## Rate limiting

Fixed-window limits stored in PostgreSQL (`rate_limit_buckets`, one atomic upsert per check), so they hold across serverless instances without Redis. Configured in `src/config/rate-limits.ts` and enforced in the services, right after the permission check:

| Operation | Limit |
| --- | --- |
| Page generation requests | 30 per user per 10 min |
| Publishing / draft syncs | 60 per organisation per 10 min |
| WordPress connect / verify | 10 per organisation per 10 min |
| Google connect, property list, manual sync | 20 per organisation per 10 min |
| Keyword CSV imports | 20 per user per 10 min |
| Checkout / billing portal | 10 per organisation per 10 min |

Exceeding one gives `RATE_LIMITED` (429) with a `Retry-After` header on API responses. Plan quotas (billing) limit total usage; these limit bursts.
