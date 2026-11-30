import { Badge } from "@/components/ui/badge";
import type { IndexState } from "@/generated/prisma/enums";
import { INDEX_STATE_LABELS } from "@/lib/indexing/diagnose";
import { cn } from "@/lib/utils";

const TONES: Record<IndexState, string> = {
  INDEXED: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  INDEXED_WITH_ISSUES: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  NOT_INDEXED: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  BLOCKED: "border-destructive/30 bg-destructive/10 text-destructive",
  UNKNOWN: "",
};

export function IndexStateBadge({ state, className }: { state: IndexState | null; className?: string }) {
  return (
    <Badge variant="outline" className={cn(state && TONES[state], className)}>
      {state ? INDEX_STATE_LABELS[state] : "Not checked"}
    </Badge>
  );
}
