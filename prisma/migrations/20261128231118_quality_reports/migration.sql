-- CreateEnum
CREATE TYPE "QualityStatus" AS ENUM ('READY_FOR_REVIEW', 'NEEDS_ATTENTION', 'BLOCKED');

-- AlterTable
ALTER TABLE "page_versions" ADD COLUMN     "quality_checked_at" TIMESTAMPTZ(3),
ADD COLUMN     "quality_report" JSONB,
ADD COLUMN     "quality_status" "QualityStatus";
