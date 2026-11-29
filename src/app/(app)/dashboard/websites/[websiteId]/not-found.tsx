import Link from "next/link";
import { GlobeIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";

export default function WebsiteNotFound() {
  return (
    <EmptyState
      icon={GlobeIcon}
      title="Website not found"
      description="This website doesn't exist, or it belongs to a different organization."
      action={
        <Button render={<Link href="/dashboard/websites" />} nativeButton={false}>
          Back to websites
        </Button>
      }
    />
  );
}
