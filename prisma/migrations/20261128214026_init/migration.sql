-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');

-- CreateEnum
CREATE TYPE "WorkspaceStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "WebsitePlatform" AS ENUM ('WORDPRESS', 'OTHER');

-- CreateEnum
CREATE TYPE "WebsiteStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "IntegrationProvider" AS ENUM ('WORDPRESS', 'GOOGLE_SEARCH_CONSOLE');

-- CreateEnum
CREATE TYPE "CredentialStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED', 'ERROR');

-- CreateEnum
CREATE TYPE "KeywordSource" AS ENUM ('MANUAL', 'SEARCH_CONSOLE', 'AI_SUGGESTED', 'IMPORT');

-- CreateEnum
CREATE TYPE "KeywordStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SearchIntent" AS ENUM ('INFORMATIONAL', 'NAVIGATIONAL', 'COMMERCIAL', 'TRANSACTIONAL');

-- CreateEnum
CREATE TYPE "OpportunityType" AS ENUM ('NEW_CONTENT', 'CONTENT_REFRESH', 'CTR_IMPROVEMENT', 'STRIKING_DISTANCE', 'CANNIBALIZATION');

-- CreateEnum
CREATE TYPE "OpportunityStatus" AS ENUM ('OPEN', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "PageType" AS ENUM ('BLOG_POST', 'LANDING_PAGE', 'SERVICE_PAGE', 'LOCATION_PAGE', 'PRODUCT_PAGE', 'OTHER');

-- CreateEnum
CREATE TYPE "PageStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ContentFormat" AS ENUM ('MARKDOWN', 'HTML');

-- CreateEnum
CREATE TYPE "VersionSource" AS ENUM ('AI_GENERATED', 'HUMAN_EDITED', 'IMPORTED');

-- CreateEnum
CREATE TYPE "WorkflowType" AS ENUM ('KEYWORD_RESEARCH', 'OPPORTUNITY_DISCOVERY', 'CONTENT_GENERATION', 'CONTENT_REFRESH', 'PAGE_PUBLISH', 'PERFORMANCE_SYNC');

-- CreateEnum
CREATE TYPE "WorkflowStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WorkflowTrigger" AS ENUM ('USER', 'SCHEDULE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "PublishAction" AS ENUM ('PUBLISH', 'UPDATE', 'UNPUBLISH');

-- CreateEnum
CREATE TYPE "PublishStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "MetricsSource" AS ENUM ('SEARCH_CONSOLE');

-- CreateEnum
CREATE TYPE "UsageMeter" AS ENUM ('AI_INPUT_TOKENS', 'AI_OUTPUT_TOKENS', 'PAGE_GENERATED', 'PAGE_PUBLISHED', 'KEYWORD_LOOKUP');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('USER', 'SYSTEM');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "external_id" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "image_url" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "external_id" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "MemberRole" NOT NULL DEFAULT 'MEMBER',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_workspaces" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "WorkspaceStatus" NOT NULL DEFAULT 'ACTIVE',
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "client_workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "websites" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "client_workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "platform" "WebsitePlatform" NOT NULL DEFAULT 'WORDPRESS',
    "status" "WebsiteStatus" NOT NULL DEFAULT 'ACTIVE',
    "default_country" VARCHAR(2) NOT NULL DEFAULT 'us',
    "default_language" VARCHAR(8) NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "websites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_credentials" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID,
    "provider" "IntegrationProvider" NOT NULL,
    "status" "CredentialStatus" NOT NULL DEFAULT 'ACTIVE',
    "label" TEXT,
    "external_account_id" TEXT,
    "encrypted_secret" TEXT NOT NULL,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "config" JSONB NOT NULL DEFAULT '{}',
    "expires_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "integration_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "keywords" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "term" TEXT NOT NULL,
    "normalized_term" TEXT NOT NULL,
    "country" VARCHAR(2) NOT NULL DEFAULT 'us',
    "language" VARCHAR(8) NOT NULL DEFAULT 'en',
    "source" "KeywordSource" NOT NULL DEFAULT 'MANUAL',
    "status" "KeywordStatus" NOT NULL DEFAULT 'ACTIVE',
    "intent" "SearchIntent",
    "search_volume" INTEGER,
    "difficulty" INTEGER,
    "cpc" DECIMAL(10,2),
    "metrics_updated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "keywords_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seo_opportunities" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "keyword_id" UUID,
    "page_id" UUID,
    "workflow_run_id" UUID,
    "type" "OpportunityType" NOT NULL,
    "status" "OpportunityStatus" NOT NULL DEFAULT 'OPEN',
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "score" INTEGER NOT NULL DEFAULT 0,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seo_opportunities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_templates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "client_workspace_id" UUID,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "page_type" "PageType" NOT NULL DEFAULT 'BLOG_POST',
    "structure" JSONB NOT NULL DEFAULT '{}',
    "generation_config" JSONB NOT NULL DEFAULT '{}',
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "page_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "template_id" UUID,
    "keyword_id" UUID,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "page_type" "PageType" NOT NULL DEFAULT 'BLOG_POST',
    "status" "PageStatus" NOT NULL DEFAULT 'DRAFT',
    "current_version_id" UUID,
    "published_version_id" UUID,
    "external_id" TEXT,
    "published_url" TEXT,
    "scheduled_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_versions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "content_format" "ContentFormat" NOT NULL DEFAULT 'MARKDOWN',
    "meta_title" TEXT,
    "meta_description" TEXT,
    "outline" JSONB,
    "word_count" INTEGER,
    "source" "VersionSource" NOT NULL,
    "change_summary" TEXT,
    "created_by_id" UUID,
    "workflow_run_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "page_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID,
    "page_id" UUID,
    "type" "WorkflowType" NOT NULL,
    "status" "WorkflowStatus" NOT NULL DEFAULT 'QUEUED',
    "trigger" "WorkflowTrigger" NOT NULL DEFAULT 'USER',
    "triggered_by_id" UUID,
    "external_run_id" TEXT,
    "idempotency_key" TEXT,
    "current_step" TEXT,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "input" JSONB NOT NULL DEFAULT '{}',
    "output" JSONB,
    "error_message" TEXT,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workflow_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publish_records" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "page_version_id" UUID NOT NULL,
    "workflow_run_id" UUID,
    "published_by_id" UUID,
    "action" "PublishAction" NOT NULL,
    "status" "PublishStatus" NOT NULL DEFAULT 'PENDING',
    "external_id" TEXT,
    "external_url" TEXT,
    "response" JSONB,
    "error_message" TEXT,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "publish_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "performance_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "page_id" UUID,
    "keyword_id" UUID,
    "source" "MetricsSource" NOT NULL DEFAULT 'SEARCH_CONSOLE',
    "date" DATE NOT NULL,
    "page_url" TEXT NOT NULL DEFAULT '',
    "query" TEXT NOT NULL DEFAULT '',
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "ctr" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "position" DOUBLE PRECISION,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "performance_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_ledger" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "client_workspace_id" UUID,
    "user_id" UUID,
    "workflow_run_id" UUID,
    "meter" "UsageMeter" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "cost_usd" DECIMAL(12,6),
    "model" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "idempotency_key" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "actor_type" "ActorType" NOT NULL,
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_external_id_key" ON "users"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_external_id_key" ON "organizations"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE INDEX "memberships_user_id_idx" ON "memberships"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organization_id_user_id_key" ON "memberships"("organization_id", "user_id");

-- CreateIndex
CREATE INDEX "client_workspaces_organization_id_status_idx" ON "client_workspaces"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "client_workspaces_organization_id_slug_key" ON "client_workspaces"("organization_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "client_workspaces_organization_id_id_key" ON "client_workspaces"("organization_id", "id");

-- CreateIndex
CREATE INDEX "websites_organization_id_client_workspace_id_idx" ON "websites"("organization_id", "client_workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "websites_organization_id_domain_key" ON "websites"("organization_id", "domain");

-- CreateIndex
CREATE UNIQUE INDEX "websites_organization_id_id_key" ON "websites"("organization_id", "id");

-- CreateIndex
CREATE INDEX "integration_credentials_organization_id_provider_idx" ON "integration_credentials"("organization_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "integration_credentials_website_id_provider_key" ON "integration_credentials"("website_id", "provider");

-- CreateIndex
CREATE INDEX "keywords_organization_id_idx" ON "keywords"("organization_id");

-- CreateIndex
CREATE INDEX "keywords_website_id_status_idx" ON "keywords"("website_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "keywords_website_id_normalized_term_country_language_key" ON "keywords"("website_id", "normalized_term", "country", "language");

-- CreateIndex
CREATE INDEX "seo_opportunities_organization_id_status_idx" ON "seo_opportunities"("organization_id", "status");

-- CreateIndex
CREATE INDEX "seo_opportunities_website_id_status_score_idx" ON "seo_opportunities"("website_id", "status", "score" DESC);

-- CreateIndex
CREATE INDEX "seo_opportunities_keyword_id_idx" ON "seo_opportunities"("keyword_id");

-- CreateIndex
CREATE INDEX "seo_opportunities_page_id_idx" ON "seo_opportunities"("page_id");

-- CreateIndex
CREATE INDEX "page_templates_client_workspace_id_idx" ON "page_templates"("client_workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "page_templates_organization_id_slug_key" ON "page_templates"("organization_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "pages_current_version_id_key" ON "pages"("current_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "pages_published_version_id_key" ON "pages"("published_version_id");

-- CreateIndex
CREATE INDEX "pages_organization_id_status_idx" ON "pages"("organization_id", "status");

-- CreateIndex
CREATE INDEX "pages_website_id_status_updated_at_idx" ON "pages"("website_id", "status", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "pages_website_id_slug_idx" ON "pages"("website_id", "slug");

-- CreateIndex
CREATE INDEX "pages_keyword_id_idx" ON "pages"("keyword_id");

-- CreateIndex
CREATE INDEX "pages_template_id_idx" ON "pages"("template_id");

-- CreateIndex
CREATE UNIQUE INDEX "pages_website_id_external_id_key" ON "pages"("website_id", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "pages_organization_id_id_key" ON "pages"("organization_id", "id");

-- CreateIndex
CREATE INDEX "page_versions_organization_id_idx" ON "page_versions"("organization_id");

-- CreateIndex
CREATE INDEX "page_versions_workflow_run_id_idx" ON "page_versions"("workflow_run_id");

-- CreateIndex
CREATE UNIQUE INDEX "page_versions_page_id_version_number_key" ON "page_versions"("page_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "page_versions_organization_id_id_key" ON "page_versions"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_runs_external_run_id_key" ON "workflow_runs"("external_run_id");

-- CreateIndex
CREATE INDEX "workflow_runs_organization_id_status_created_at_idx" ON "workflow_runs"("organization_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "workflow_runs_organization_id_created_at_idx" ON "workflow_runs"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "workflow_runs_website_id_created_at_idx" ON "workflow_runs"("website_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "workflow_runs_page_id_idx" ON "workflow_runs"("page_id");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_runs_organization_id_idempotency_key_key" ON "workflow_runs"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "publish_records_organization_id_created_at_idx" ON "publish_records"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "publish_records_page_id_created_at_idx" ON "publish_records"("page_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "publish_records_website_id_created_at_idx" ON "publish_records"("website_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "publish_records_page_version_id_idx" ON "publish_records"("page_version_id");

-- CreateIndex
CREATE INDEX "publish_records_workflow_run_id_idx" ON "publish_records"("workflow_run_id");

-- CreateIndex
CREATE INDEX "performance_snapshots_organization_id_date_idx" ON "performance_snapshots"("organization_id", "date");

-- CreateIndex
CREATE INDEX "performance_snapshots_page_id_date_idx" ON "performance_snapshots"("page_id", "date");

-- CreateIndex
CREATE INDEX "performance_snapshots_keyword_id_date_idx" ON "performance_snapshots"("keyword_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "performance_snapshots_website_id_source_date_page_url_query_key" ON "performance_snapshots"("website_id", "source", "date", "page_url", "query");

-- CreateIndex
CREATE UNIQUE INDEX "usage_ledger_idempotency_key_key" ON "usage_ledger"("idempotency_key");

-- CreateIndex
CREATE INDEX "usage_ledger_organization_id_meter_occurred_at_idx" ON "usage_ledger"("organization_id", "meter", "occurred_at");

-- CreateIndex
CREATE INDEX "usage_ledger_client_workspace_id_occurred_at_idx" ON "usage_ledger"("client_workspace_id", "occurred_at");

-- CreateIndex
CREATE INDEX "usage_ledger_workflow_run_id_idx" ON "usage_ledger"("workflow_run_id");

-- CreateIndex
CREATE INDEX "audit_events_organization_id_created_at_idx" ON "audit_events"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_events_organization_id_entity_type_entity_id_idx" ON "audit_events"("organization_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_events_actor_user_id_idx" ON "audit_events"("actor_user_id");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_workspaces" ADD CONSTRAINT "client_workspaces_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "websites" ADD CONSTRAINT "websites_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "websites" ADD CONSTRAINT "websites_organization_id_client_workspace_id_fkey" FOREIGN KEY ("organization_id", "client_workspace_id") REFERENCES "client_workspaces"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_credentials" ADD CONSTRAINT "integration_credentials_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_credentials" ADD CONSTRAINT "integration_credentials_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keywords" ADD CONSTRAINT "keywords_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keywords" ADD CONSTRAINT "keywords_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_opportunities" ADD CONSTRAINT "seo_opportunities_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_opportunities" ADD CONSTRAINT "seo_opportunities_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_opportunities" ADD CONSTRAINT "seo_opportunities_keyword_id_fkey" FOREIGN KEY ("keyword_id") REFERENCES "keywords"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_opportunities" ADD CONSTRAINT "seo_opportunities_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_opportunities" ADD CONSTRAINT "seo_opportunities_workflow_run_id_fkey" FOREIGN KEY ("workflow_run_id") REFERENCES "workflow_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_templates" ADD CONSTRAINT "page_templates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_templates" ADD CONSTRAINT "page_templates_organization_id_client_workspace_id_fkey" FOREIGN KEY ("organization_id", "client_workspace_id") REFERENCES "client_workspaces"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "page_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_keyword_id_fkey" FOREIGN KEY ("keyword_id") REFERENCES "keywords"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "page_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_published_version_id_fkey" FOREIGN KEY ("published_version_id") REFERENCES "page_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_organization_id_page_id_fkey" FOREIGN KEY ("organization_id", "page_id") REFERENCES "pages"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_workflow_run_id_fkey" FOREIGN KEY ("workflow_run_id") REFERENCES "workflow_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_runs" ADD CONSTRAINT "workflow_runs_triggered_by_id_fkey" FOREIGN KEY ("triggered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publish_records" ADD CONSTRAINT "publish_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publish_records" ADD CONSTRAINT "publish_records_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publish_records" ADD CONSTRAINT "publish_records_organization_id_page_id_fkey" FOREIGN KEY ("organization_id", "page_id") REFERENCES "pages"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publish_records" ADD CONSTRAINT "publish_records_organization_id_page_version_id_fkey" FOREIGN KEY ("organization_id", "page_version_id") REFERENCES "page_versions"("organization_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publish_records" ADD CONSTRAINT "publish_records_workflow_run_id_fkey" FOREIGN KEY ("workflow_run_id") REFERENCES "workflow_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publish_records" ADD CONSTRAINT "publish_records_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_snapshots" ADD CONSTRAINT "performance_snapshots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_snapshots" ADD CONSTRAINT "performance_snapshots_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_snapshots" ADD CONSTRAINT "performance_snapshots_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_snapshots" ADD CONSTRAINT "performance_snapshots_keyword_id_fkey" FOREIGN KEY ("keyword_id") REFERENCES "keywords"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_ledger" ADD CONSTRAINT "usage_ledger_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_ledger" ADD CONSTRAINT "usage_ledger_client_workspace_id_fkey" FOREIGN KEY ("client_workspace_id") REFERENCES "client_workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_ledger" ADD CONSTRAINT "usage_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_ledger" ADD CONSTRAINT "usage_ledger_workflow_run_id_fkey" FOREIGN KEY ("workflow_run_id") REFERENCES "workflow_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
