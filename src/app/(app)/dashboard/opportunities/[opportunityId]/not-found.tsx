import Link from "next/link";
import { LightbulbIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";

export default function OpportunityNotFound() {
  return (
    <EmptyState
      icon={LightbulbIcon}
      title="Opportunity not found"
      description="This opportunity doesn't exist, or it belongs to a different organization."
      action={
        <Button render={<Link href="/dashboard/opportunities" />} nativeButton={false}>
          Back to opportunities
        </Button>
      }
    />
  );
}
