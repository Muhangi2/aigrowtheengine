import type { PageStatus } from "@/generated/prisma/enums";

/**
 * Page lifecycle. Pure data, shared by the server (which enforces it) and
 * the UI (which only uses it to decide what to show).
 *
 *   DRAFT ──submit──► REVIEW_REQUIRED ──approve──► APPROVED ──► PUBLISHING ──► PUBLISHED
 *     ▲                     │ request changes          │                 └──► FAILED
 *     └─────────────────────┘                          │
 *   any editable state ──edit / restore──► DRAFT        │
 *   DRAFT, REVIEW_REQUIRED, APPROVED, PUBLISHED, FAILED ──generate──► GENERATING ──► DRAFT | FAILED
 *
 * GENERATING and PUBLISHING are owned by background jobs: people can't edit
 * or change a page while a job is working on it.
 */

export type PageTransition =
  | "submit" // editor asks for review
  | "approve" // reviewer approves a specific version
  | "request_changes" // reviewer sends it back
  | "edit" // a new version is saved (or an old one restored)
  | "start_generation"
  | "finish_generation"
  | "fail_generation"
  | "start_publishing"
  | "finish_publishing"
  | "finish_draft_sync" // sent to the CMS as a draft: still approved, not live
  | "fail_publishing";

/** from-state → allowed transitions → resulting state */
export const PAGE_TRANSITIONS: Record<PageStatus, Partial<Record<PageTransition, PageStatus>>> = {
  DRAFT: { submit: "REVIEW_REQUIRED", edit: "DRAFT", start_generation: "GENERATING" },
  GENERATING: { finish_generation: "DRAFT", fail_generation: "FAILED" },
  REVIEW_REQUIRED: { approve: "APPROVED", request_changes: "DRAFT", edit: "DRAFT", start_generation: "GENERATING" },
  APPROVED: { start_publishing: "PUBLISHING", edit: "DRAFT", start_generation: "GENERATING" },
  PUBLISHING: { finish_publishing: "PUBLISHED", finish_draft_sync: "APPROVED", fail_publishing: "FAILED" },
  PUBLISHED: { edit: "DRAFT", start_generation: "GENERATING", start_publishing: "PUBLISHING" },
  FAILED: { submit: "REVIEW_REQUIRED", edit: "DRAFT", start_generation: "GENERATING", start_publishing: "PUBLISHING" },
};

export function nextStatus(from: PageStatus, transition: PageTransition): PageStatus | null {
  return PAGE_TRANSITIONS[from][transition] ?? null;
}

export const canTransitionPage = (from: PageStatus, transition: PageTransition) => nextStatus(from, transition) !== null;

/** People can save new versions in these states. */
export const isPageEditable = (status: PageStatus) => canTransitionPage(status, "edit");

/** A background job owns the page. */
export const isPageBusy = (status: PageStatus) => status === "GENERATING" || status === "PUBLISHING";

export const PAGE_STATUS_LABELS: Record<PageStatus, string> = {
  DRAFT: "Draft",
  GENERATING: "Generating",
  REVIEW_REQUIRED: "Review required",
  APPROVED: "Approved",
  PUBLISHING: "Publishing",
  PUBLISHED: "Published",
  FAILED: "Failed",
};

export const PAGE_STATUS_DESCRIPTIONS: Record<PageStatus, string> = {
  DRAFT: "Being written or edited. Submit it for approval when it's ready.",
  GENERATING: "AI is writing a new version. Editing is paused until it finishes.",
  REVIEW_REQUIRED: "Waiting for an admin or owner to approve it or request changes.",
  APPROVED: "Approved and ready to publish. Editing creates a new draft that needs approval again.",
  PUBLISHING: "Being published. Editing is paused until it finishes.",
  PUBLISHED: "Live on the website. Editing creates a new draft; the live version stays until a new one is approved and published.",
  FAILED: "The last generation or publishing attempt failed. Edit, regenerate or try again.",
};
