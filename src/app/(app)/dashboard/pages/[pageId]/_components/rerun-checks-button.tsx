"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCwIcon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { rerunQualityChecksAction } from "../../actions";

export function RerunChecksButton({ pageId }: { pageId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await rerunQualityChecksAction(pageId);
          if (!result.ok) toast.error(result.error.message);
          else toast.success("Quality checks re-run");
          router.refresh();
        })
      }
    >
      <RefreshCwIcon data-icon="inline-start" className={pending ? "animate-spin" : undefined} aria-hidden />
      Re-run
    </Button>
  );
}
