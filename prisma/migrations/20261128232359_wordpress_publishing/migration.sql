-- WordPress publishing: CMS sync state on pages; one publish record per workflow run.
-- AlterEnum
ALTER TYPE "PublishAction" ADD VALUE 'SYNC_DRAFT';

-- DropIndex
DROP INDEX "publish_records_workflow_run_id_idx";

-- AlterTable
ALTER TABLE "pages" ADD COLUMN     "external_post_type" TEXT,
ADD COLUMN     "external_status" TEXT,
ADD COLUMN     "last_synced_at" TIMESTAMPTZ(3),
ADD COLUMN     "last_synced_version_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "publish_records_workflow_run_id_key" ON "publish_records"("workflow_run_id");

