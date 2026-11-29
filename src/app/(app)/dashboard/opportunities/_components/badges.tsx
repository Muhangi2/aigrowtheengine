import type { OpportunityPriority, OpportunityStatus, SearchIntent } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { INTENT_LABELS, PRIORITY_LABELS, STATUS_LABELS } from "@/lib/opportunities/status";
import { cn } from "@/lib/utils";

const statusStyles: Record<OpportunityStatus, string> = {
  OPEN: "",
  ACCEPTED: "border-primary/40",
  IN_PROGRESS: "border-primary bg-primary/10",
  COMPLETED: "bg-secondary",
  DISMISSED: "text-muted-foreground line-through",
};

export function StatusBadge({ status }: { status: OpportunityStatus }) {
  return (
    <Badge variant="outline" className={statusStyles[status]}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const priorityDots: Record<OpportunityPriority, string> = {
  HIGH: "bg-destructive",
  MEDIUM: "bg-primary/60",
  LOW: "bg-muted-foreground/40",
};

/** Priority with a coloured dot; the text carries the meaning, not just the colour. */
export function PriorityBadge({ priority }: { priority: OpportunityPriority }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span className={cn("size-2 rounded-full", priorityDots[priority])} aria-hidden />
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

export function IntentBadge({ intent }: { intent: SearchIntent | null }) {
  if (!intent) return <span className="text-muted-foreground">—</span>;
  return <Badge variant="secondary">{INTENT_LABELS[intent]}</Badge>;
}
