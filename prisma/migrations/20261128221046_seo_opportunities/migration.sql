-- Opportunities: page templates, priority, intent, audience and keyword grouping.
-- The old single keyword_id is replaced by the opportunity_keywords join table.

-- CreateEnum
CREATE TYPE "OpportunityPriority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- DropForeignKey
ALTER TABLE "seo_opportunities" DROP CONSTRAINT "seo_opportunities_keyword_id_fkey";

-- DropIndex
DROP INDEX "seo_opportunities_keyword_id_idx";

-- DropIndex
DROP INDEX "seo_opportunities_organization_id_status_idx";

-- DropIndex
DROP INDEX "seo_opportunities_website_id_status_score_idx";

-- AlterTable
ALTER TABLE "seo_opportunities" DROP COLUMN "keyword_id",
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "dedupe_key" TEXT NOT NULL,
ADD COLUMN     "information_needed" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "intent" "SearchIntent" NOT NULL,
ADD COLUMN     "priority" "OpportunityPriority" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "target_audience" TEXT,
ADD COLUMN     "template_inputs" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "template_key" TEXT NOT NULL,
ADD COLUMN     "template_version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "type" SET DEFAULT 'NEW_CONTENT';

-- CreateTable
CREATE TABLE "opportunity_keywords" (
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "opportunity_id" UUID NOT NULL,
    "keyword_id" UUID NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "opportunity_keywords_pkey" PRIMARY KEY ("opportunity_id","keyword_id")
);

-- CreateIndex
CREATE INDEX "opportunity_keywords_keyword_id_idx" ON "opportunity_keywords"("keyword_id");

-- CreateIndex
CREATE INDEX "opportunity_keywords_organization_id_idx" ON "opportunity_keywords"("organization_id");

-- CreateIndex
CREATE INDEX "opportunity_keywords_website_id_idx" ON "opportunity_keywords"("website_id");

-- CreateIndex
CREATE UNIQUE INDEX "keywords_website_id_id_key" ON "keywords"("website_id", "id");

-- CreateIndex
CREATE INDEX "seo_opportunities_organization_id_status_priority_score_idx" ON "seo_opportunities"("organization_id", "status", "priority", "score" DESC);

-- CreateIndex
CREATE INDEX "seo_opportunities_website_id_status_priority_score_idx" ON "seo_opportunities"("website_id", "status", "priority", "score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "seo_opportunities_website_id_dedupe_key_key" ON "seo_opportunities"("website_id", "dedupe_key");

-- CreateIndex
CREATE UNIQUE INDEX "seo_opportunities_website_id_id_key" ON "seo_opportunities"("website_id", "id");

-- AddForeignKey
ALTER TABLE "seo_opportunities" ADD CONSTRAINT "seo_opportunities_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_keywords" ADD CONSTRAINT "opportunity_keywords_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_keywords" ADD CONSTRAINT "opportunity_keywords_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_keywords" ADD CONSTRAINT "opportunity_keywords_website_id_opportunity_id_fkey" FOREIGN KEY ("website_id", "opportunity_id") REFERENCES "seo_opportunities"("website_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_keywords" ADD CONSTRAINT "opportunity_keywords_website_id_keyword_id_fkey" FOREIGN KEY ("website_id", "keyword_id") REFERENCES "keywords"("website_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

