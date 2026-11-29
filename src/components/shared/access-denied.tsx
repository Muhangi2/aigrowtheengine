import { ShieldAlertIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";

export function AccessDenied({
  message = "Your role doesn't include access to this page. Ask an owner if you need it.",
}: {
  message?: string;
}) {
  return <EmptyState icon={ShieldAlertIcon} title="You don't have access" description={message} />;
}
