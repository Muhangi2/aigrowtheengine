import { dashboardNav } from "@/config/navigation";
import { cn } from "@/lib/utils";

/** The navigation section a page title belongs to, if it is a top-level page. */
function sectionFor(title: string) {
  return dashboardNav.find((group) => group.items.some((item) => item.title === title))?.label;
}

type PageHeaderProps = {
  title: string;
  description?: string;
  /** Small mono label above the title, e.g. the navigation section. */
  eyebrow?: string;
  /** Buttons or other controls shown on the right. */
  actions?: React.ReactNode;
  className?: string;
};

export function PageHeader({ title, description, eyebrow: eyebrowProp, actions, className }: PageHeaderProps) {
  const eyebrow = eyebrowProp ?? sectionFor(title);
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="space-y-2">
        {eyebrow && (
          <p className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
            <span aria-hidden className="h-px w-5 bg-current opacity-60" />
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-medium tracking-[-0.03em] sm:text-[2rem] sm:leading-tight">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
