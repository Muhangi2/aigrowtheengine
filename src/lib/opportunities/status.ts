import type { OpportunityPriority, OpportunityStatus } from "@/generated/prisma/enums";

/**
 * Allowed status changes. OPEN → ACCEPTED → IN_PROGRESS → COMPLETED is the
 * main path; DISMISSED and COMPLETED can be reopened.
 */
export const STATUS_TRANSITIONS: Record<OpportunityStatus, readonly OpportunityStatus[]> = {
  OPEN: ["ACCEPTED", "DISMISSED"],
  ACCEPTED: ["IN_PROGRESS", "OPEN", "DISMISSED"],
  IN_PROGRESS: ["COMPLETED", "ACCEPTED"],
  COMPLETED: ["IN_PROGRESS"],
  DISMISSED: ["OPEN"],
};

export function canTransition(from: OpportunityStatus, to: OpportunityStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

/** Completed opportunities are locked; reopen to edit. */
export const isEditableStatus = (status: OpportunityStatus) => status !== "COMPLETED";

export const STATUS_LABELS: Record<OpportunityStatus, string> = {
  OPEN: "Open",
  ACCEPTED: "Accepted",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  DISMISSED: "Dismissed",
};

/** Verb shown on the button that moves an opportunity into a status. */
export const STATUS_ACTIONS: Record<OpportunityStatus, string> = {
  OPEN: "Reopen",
  ACCEPTED: "Accept",
  IN_PROGRESS: "Start work",
  COMPLETED: "Mark completed",
  DISMISSED: "Dismiss",
};

export const PRIORITY_LABELS: Record<OpportunityPriority, string> = { HIGH: "High", MEDIUM: "Medium", LOW: "Low" };

export const INTENT_LABELS = {
  INFORMATIONAL: "Informational",
  NAVIGATIONAL: "Navigational",
  COMMERCIAL: "Commercial",
  TRANSACTIONAL: "Transactional",
} as const;

export const INTENT_DESCRIPTIONS = {
  INFORMATIONAL: "Looking for information or an answer.",
  NAVIGATIONAL: "Looking for a specific site or brand.",
  COMMERCIAL: "Researching options before buying.",
  TRANSACTIONAL: "Ready to buy, book or contact.",
} as const;
