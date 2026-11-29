import Link from "next/link";
import { FileQuestionIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <EmptyState
        icon={FileQuestionIcon}
        title="Page not found"
        description="The page you're looking for doesn't exist or has been moved."
        action={
          <Button render={<Link href="/dashboard" />} nativeButton={false}>
            Back to dashboard
          </Button>
        }
        className="w-full max-w-lg"
      />
    </main>
  );
}
