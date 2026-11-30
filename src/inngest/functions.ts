import "server-only";
import { indexInspectionDaily, indexInspectionWorkflow } from "./workflows/index-inspection";
import { workflowMaintenance } from "./workflows/maintenance";
import { pageGenerationWorkflow } from "./workflows/page-generation";
import { pagePublishWorkflow } from "./workflows/page-publish";
import { searchConsoleDailySync, searchConsoleSyncWorkflow } from "./workflows/search-console-sync";
import { systemTestWorkflow } from "./workflows/system-test";

/**
 * Every Inngest function the app serves. Register new workflows here; they
 * sync to Inngest when the app is deployed (or when the dev server
 * discovers it locally).
 */
export const inngestFunctions = [
  pageGenerationWorkflow,
  pagePublishWorkflow,
  searchConsoleSyncWorkflow,
  searchConsoleDailySync,
  indexInspectionWorkflow,
  indexInspectionDaily,
  systemTestWorkflow,
  workflowMaintenance,
];
