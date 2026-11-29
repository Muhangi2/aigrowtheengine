import { CheckCircle2Icon, CircleDashedIcon, Loader2Icon, XCircleIcon, BanIcon } from "@/components/icons";
import type { WorkflowStatus } from "@/generated/prisma/enums";
import { WORKFLOW_STATUS_LABELS } from "@/lib/workflows/labels";
import { cn } from "@/lib/utils";

const icons: Record<WorkflowStatus, React.ComponentType<{ className?: string }>> = {
  QUEUED: CircleDashedIcon,
  RUNNING: Loader2Icon,
  SUCCEEDED: CheckCircle2Icon,
  FAILED: XCircleIcon,
  CANCELLED: BanIcon,
};

const tones: Record<WorkflowStatus, string> = {
  QUEUED: "text-muted-foreground",
  RUNNING: "text-primary",
  SUCCEEDED: "text-emerald-600 dark:text-emerald-400",
  FAILED: "text-destructive",
  CANCELLED: "text-muted-foreground",
};

export function WorkflowStatusBadge({ status }: { status: WorkflowStatus }) {
  const Icon = icons[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", tones[status])}>
      <Icon className={cn("size-4", status === "RUNNING" && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {WORKFLOW_STATUS_LABELS[status]}
    </span>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${value}%` }} />
    </div>
  );
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}
