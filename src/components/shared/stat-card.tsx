import type { AppIcon } from "@/components/icons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type StatCardProps = {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: AppIcon;
};

export function StatCard({ label, value, hint, icon: Icon }: StatCardProps) {
  return (
    <Card className="transition-shadow hover:shadow-[0_12px_30px_-18px_rgb(0_0_0/0.25)]">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="font-mono text-[10px] font-medium tracking-[0.16em] text-muted-foreground uppercase">
          {label}
        </CardTitle>
        {Icon && (
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
            <Icon className="size-4" weight="duotone" aria-hidden />
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-1">
        <div className="text-4xl font-medium tracking-[-0.04em] tabular-nums">{value}</div>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
