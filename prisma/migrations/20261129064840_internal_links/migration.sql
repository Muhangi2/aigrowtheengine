-- Internal linking: link relationships between pages on the same website.
-- CreateEnum
CREATE TYPE "InternalLinkStatus" AS ENUM ('SUGGESTED', 'APPLIED', 'REJECTED', 'BROKEN');

-- CreateTable
CREATE TABLE "internal_links" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "source_page_id" UUID NOT NULL,
    "target_page_id" UUID NOT NULL,
    "status" "InternalLinkStatus" NOT NULL DEFAULT 'SUGGESTED',
    "origin" TEXT NOT NULL DEFAULT 'engine',
    "anchor_text" TEXT NOT NULL,
    "section_index" INTEGER,
    "context" TEXT,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source_version_id" UUID,
    "applied_version_id" UUID,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "internal_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "internal_links_target_page_id_status_idx" ON "internal_links"("target_page_id", "status");

-- CreateIndex
CREATE INDEX "internal_links_organization_id_idx" ON "internal_links"("organization_id");

-- CreateIndex
CREATE INDEX "internal_links_website_id_idx" ON "internal_links"("website_id");

-- CreateIndex
CREATE UNIQUE INDEX "internal_links_source_page_id_target_page_id_key" ON "internal_links"("source_page_id", "target_page_id");

-- CreateIndex
CREATE UNIQUE INDEX "pages_website_id_id_key" ON "pages"("website_id", "id");

-- AddForeignKey
ALTER TABLE "internal_links" ADD CONSTRAINT "internal_links_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_links" ADD CONSTRAINT "internal_links_organization_id_website_id_fkey" FOREIGN KEY ("organization_id", "website_id") REFERENCES "websites"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_links" ADD CONSTRAINT "internal_links_website_id_source_page_id_fkey" FOREIGN KEY ("website_id", "source_page_id") REFERENCES "pages"("website_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_links" ADD CONSTRAINT "internal_links_website_id_target_page_id_fkey" FOREIGN KEY ("website_id", "target_page_id") REFERENCES "pages"("website_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_links" ADD CONSTRAINT "internal_links_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

