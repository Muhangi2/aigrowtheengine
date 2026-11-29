import { CheckCircle2Icon, CircleDotIcon, EyeIcon, GlobeIcon, Loader2Icon, PencilLineIcon, XCircleIcon } from "@/components/icons";
import type { PageStatus } from "@/generated/prisma/enums";
import { PAGE_STATUS_LABELS } from "@/lib/pages/lifecycle";
import { cn } from "@/lib/utils";

const styles: Record<PageStatus, { icon: React.ComponentType<{ className?: string }>; className: string }> = {
  DRAFT: { icon: PencilLineIcon, className: "border-border bg-muted text-foreground" },
  GENERATING: { icon: Loader2Icon, className: "border-primary/30 bg-primary/10 text-primary" },
  REVIEW_REQUIRED: { icon: EyeIcon, className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  APPROVED: { icon: CheckCircle2Icon, className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  PUBLISHING: { icon: Loader2Icon, className: "border-primary/30 bg-primary/10 text-primary" },
  PUBLISHED: { icon: GlobeIcon, className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  FAILED: { icon: XCircleIcon, className: "border-destructive/30 bg-destructive/10 text-destructive" },
};

export function PageStatusBadge({ status, className }: { status: PageStatus; className?: string }) {
  const { icon: Icon, className: tone } = styles[status] ?? { icon: CircleDotIcon, className: "" };
  const busy = status === "GENERATING" || status === "PUBLISHING";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium", tone, className)}>
      <Icon className={cn("size-3.5", busy && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {PAGE_STATUS_LABELS[status]}
    </span>
  );
}
