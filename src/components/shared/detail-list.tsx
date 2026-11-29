import { cn } from "@/lib/utils";

export type DetailItem = {
  label: string;
  value: React.ReactNode;
  /** Span both columns (for long text). */
  wide?: boolean;
};

/** Label/value pairs for detail pages. Empty values show a muted dash. */
export function DetailList({ items, className }: { items: DetailItem[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-4 sm:grid-cols-2", className)}>
      {items.map((item) => {
        const empty = item.value === null || item.value === undefined || item.value === "" ||
          (Array.isArray(item.value) && item.value.length === 0);
        return (
          <div key={item.label} className={cn("min-w-0 space-y-1", item.wide && "sm:col-span-2")}>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{item.label}</dt>
            <dd className="text-sm break-words whitespace-pre-line">
              {empty ? <span className="text-muted-foreground">—</span> : item.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Renders a list of labels as small chips. */
export function TagList({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className="rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
          {item}
        </li>
      ))}
    </ul>
  );
}
