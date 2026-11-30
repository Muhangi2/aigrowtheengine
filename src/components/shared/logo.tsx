import { cn } from "@/lib/utils";
import { siteConfig } from "@/config/site";

/**
 * The Rankwell mark: three ascending ranks on a solid tile. Monochrome by
 * design: it inherits the text colour, so it works on any surface.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7 shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <g fill="var(--background)">
        <rect x="7.5" y="17" width="4.5" height="8" rx="1.5" />
        <rect x="13.75" y="12.5" width="4.5" height="12.5" rx="1.5" />
        <rect x="20" y="7" width="4.5" height="18" rx="1.5" />
      </g>
    </svg>
  );
}

export function Logo({
  className,
  showName = true,
}: {
  className?: string;
  showName?: boolean;
}) {
  return (
    <span className={cn("flex items-center gap-2 text-foreground", className)}>
      <LogoMark />
      {showName && (
        <span className="truncate text-[1.05rem] font-semibold tracking-[-0.03em]">
          {siteConfig.name.toLowerCase()}
        </span>
      )}
    </span>
  );
}
