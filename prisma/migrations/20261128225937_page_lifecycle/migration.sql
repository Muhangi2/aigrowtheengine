-- Page lifecycle: draft, generating, review_required, approved, publishing, published, failed.
-- Old states are mapped explicitly so existing rows convert safely.
-- AlterEnum
BEGIN;
CREATE TYPE "PageStatus_new" AS ENUM ('DRAFT', 'GENERATING', 'REVIEW_REQUIRED', 'APPROVED', 'PUBLISHING', 'PUBLISHED', 'FAILED');
ALTER TABLE "public"."pages" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "pages" ALTER COLUMN "status" TYPE "PageStatus_new" USING (
  CASE "status"::text
    WHEN 'IN_REVIEW' THEN 'REVIEW_REQUIRED'
    WHEN 'SCHEDULED' THEN 'APPROVED'
    WHEN 'UNPUBLISHED' THEN 'DRAFT'
    WHEN 'ARCHIVED' THEN 'DRAFT'
    ELSE "status"::text
  END
)::"PageStatus_new";
ALTER TYPE "PageStatus" RENAME TO "PageStatus_old";
ALTER TYPE "PageStatus_new" RENAME TO "PageStatus";
DROP TYPE "public"."PageStatus_old";
ALTER TABLE "pages" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- AlterTable
ALTER TABLE "pages" ADD COLUMN     "approved_at" TIMESTAMPTZ(3),
ADD COLUMN     "approved_by_id" UUID,
ADD COLUMN     "approved_version_id" UUID,
ADD COLUMN     "review_note" TEXT,
ADD COLUMN     "status_changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "status_message" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "pages_approved_version_id_key" ON "pages"("approved_version_id");

-- CreateIndex
CREATE INDEX "pages_approved_by_id_idx" ON "pages"("approved_by_id");

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_approved_version_id_fkey" FOREIGN KEY ("approved_version_id") REFERENCES "page_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


