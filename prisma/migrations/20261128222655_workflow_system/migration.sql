-- Background workflow system.
ALTER TYPE "WorkflowType" ADD VALUE 'CONTENT_VALIDATION';
ALTER TYPE "WorkflowType" ADD VALUE 'SYSTEM_TEST';

-- Structured failure details for the UI and debugging.
ALTER TABLE "workflow_runs" ADD COLUMN "error_details" JSONB;

-- A workflow run creates at most one version per page (retry safety).
CREATE UNIQUE INDEX "page_versions_page_id_workflow_run_id_key" ON "page_versions"("page_id", "workflow_run_id");
