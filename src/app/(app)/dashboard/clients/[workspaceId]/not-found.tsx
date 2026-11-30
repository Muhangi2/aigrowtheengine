import Link from "next/link";
import { UsersIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";

export default function ClientNotFound() {
  return (
    <EmptyState
      icon={UsersIcon}
      title="Business not found"
      description="This business doesn't exist, or it belongs to a different organization."
      action={
        <Button render={<Link href="/dashboard/clients" />} nativeButton={false}>
          Back to businesses
        </Button>
      }
    />
  );
}
