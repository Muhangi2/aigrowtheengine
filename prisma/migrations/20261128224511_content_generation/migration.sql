-- AlterTable
ALTER TABLE "page_versions" ADD COLUMN     "h1" TEXT,
ADD COLUMN     "slug" TEXT;

-- AlterTable
ALTER TABLE "pages" ADD COLUMN     "template_key" TEXT;

-- AlterTable
ALTER TABLE "websites" ADD COLUMN     "approved_facts" TEXT[] DEFAULT ARRAY[]::TEXT[];
