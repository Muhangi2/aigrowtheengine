import type { WorkflowStatus, WorkflowType } from "@/generated/prisma/enums";

export const WORKFLOW_TYPE_LABELS: Record<WorkflowType, string> = {
  KEYWORD_RESEARCH: "Keyword research",
  OPPORTUNITY_DISCOVERY: "Opportunity discovery",
  CONTENT_GENERATION: "Page generation",
  CONTENT_VALIDATION: "Content validation",
  CONTENT_REFRESH: "Content refresh",
  PAGE_PUBLISH: "WordPress publishing",
  PERFORMANCE_SYNC: "SEO data sync",
  INDEX_INSPECTION: "Index check",
  SYSTEM_TEST: "System test",
};

export const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, string> = {
  QUEUED: "Queued",
  RUNNING: "Running",
  SUCCEEDED: "Succeeded",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

export const TERMINAL_STATUSES: readonly WorkflowStatus[] = ["SUCCEEDED", "FAILED", "CANCELLED"];
export const isTerminalStatus = (status: WorkflowStatus) => TERMINAL_STATUSES.includes(status);

/** What the frontend receives about a run. Never includes raw input or stack traces. */
export type WorkflowRunDto = {
  id: string;
  type: WorkflowType;
  status: WorkflowStatus;
  progress: number;
  currentStep: string | null;
  attempt: number;
  errorMessage: string | null;
  website: { id: string; name: string } | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
};
