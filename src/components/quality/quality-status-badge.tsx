import { CheckCircle2Icon, CircleAlertIcon, OctagonXIcon } from "@/components/icons";
import type { QualityStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

const config: Record<QualityStatus, { label: string; icon: React.ComponentType<{ className?: string }>; className: string }> = {
  READY_FOR_REVIEW: { label: "Checks passed", icon: CheckCircle2Icon, className: "text-emerald-700 dark:text-emerald-400" },
  NEEDS_ATTENTION: { label: "Warnings", icon: CircleAlertIcon, className: "text-amber-700 dark:text-amber-300" },
  BLOCKED: { label: "Checks failed", icon: OctagonXIcon, className: "text-destructive" },
};

export function QualityStatusBadge({ status, className }: { status: QualityStatus | null; className?: string }) {
  if (!status) return <span className={cn("text-xs text-muted-foreground", className)}>Not checked</span>;
  const { label, icon: Icon, className: tone } = config[status];
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", tone, className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
