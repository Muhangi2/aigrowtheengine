-- CreateEnum
CREATE TYPE "IndexState" AS ENUM ('INDEXED', 'INDEXED_WITH_ISSUES', 'NOT_INDEXED', 'BLOCKED', 'UNKNOWN');

-- AlterEnum
ALTER TYPE "WorkflowType" ADD VALUE 'INDEX_INSPECTION';

-- AlterTable
ALTER TABLE "pages" ADD COLUMN     "index_checked_at" TIMESTAMPTZ(3),
ADD COLUMN     "index_state" "IndexState";

-- CreateTable
CREATE TABLE "index_inspections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "workflow_run_id" UUID,
    "url" TEXT NOT NULL,
    "property_url" TEXT NOT NULL,
    "state" "IndexState" NOT NULL,
    "verdict" TEXT,
    "coverage_state" TEXT,
    "indexing_state" TEXT,
    "robots_txt_state" TEXT,
    "page_fetch_state" TEXT,
    "crawled_as" TEXT,
    "last_crawl_time" TIMESTAMPTZ(3),
    "google_canonical" TEXT,
    "user_canonical" TEXT,
    "expected_canonical" TEXT,
    "sitemaps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "referring_urls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "inspection_link" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "index_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "index_inspections_page_id_created_at_idx" ON "index_inspections"("page_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "index_inspections_website_id_created_at_idx" ON "index_inspections"("website_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "index_inspections_organization_id_idx" ON "index_inspections"("organization_id");

-- CreateIndex
CREATE INDEX "pages_website_id_index_checked_at_idx" ON "pages"("website_id", "index_checked_at");

-- AddForeignKey
ALTER TABLE "index_inspections" ADD CONSTRAINT "index_inspections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "index_inspections" ADD CONSTRAINT "index_inspections_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "index_inspections" ADD CONSTRAINT "index_inspections_organization_id_page_id_fkey" FOREIGN KEY ("organization_id", "page_id") REFERENCES "pages"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
