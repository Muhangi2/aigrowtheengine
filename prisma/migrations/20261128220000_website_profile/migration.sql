-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WebsitePlatform" ADD VALUE 'WEBFLOW';
ALTER TYPE "WebsitePlatform" ADD VALUE 'SHOPIFY';
ALTER TYPE "WebsitePlatform" ADD VALUE 'WIX';
ALTER TYPE "WebsitePlatform" ADD VALUE 'SQUARESPACE';
ALTER TYPE "WebsitePlatform" ADD VALUE 'CUSTOM';

-- AlterTable
ALTER TABLE "client_workspaces" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "websites" ADD COLUMN     "brand_voice" TEXT,
ADD COLUMN     "business_description" TEXT,
ADD COLUMN     "industry" TEXT,
ADD COLUMN     "services" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "target_audience" TEXT,
ADD COLUMN     "target_locations" TEXT[] DEFAULT ARRAY[]::TEXT[];
