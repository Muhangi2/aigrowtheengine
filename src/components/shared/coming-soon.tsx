import { ConstructionIcon, type AppIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import type { NavItem } from "@/config/navigation";

/** Placeholder page for a navigation section that hasn't been built yet. */
export function ComingSoon({
  item,
  icon,
  message,
}: {
  item: NavItem;
  icon?: AppIcon;
  message: string;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={item.title}
        description={item.description}
        actions={<Badge variant="secondary">Coming soon</Badge>}
      />
      <EmptyState
        icon={icon ?? item.icon ?? ConstructionIcon}
        title={`${item.title} isn't available yet`}
        description={message}
      />
    </div>
  );
}
