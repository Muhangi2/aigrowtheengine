import Link from "next/link";
import { FileTextIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";

export default function PageNotFound() {
  return (
    <EmptyState
      icon={FileTextIcon}
      title="Page not found"
      description="This page or version doesn't exist, or it belongs to a different organization."
      action={
        <Button render={<Link href="/dashboard/opportunities" />} nativeButton={false}>
          Back to opportunities
        </Button>
      }
    />
  );
}
