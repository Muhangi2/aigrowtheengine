"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/errors";
import { openBillingPortalAction, startCheckoutAction } from "../actions";

function useRedirectAction() {
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<ActionResult<{ url: string }>>) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) window.location.assign(result.data.url); // provider-hosted page
      else toast.error(result.error.message);
    });
  return { pending, run };
}

export function ChoosePlanButton({ planKey, label, variant = "default" }: { planKey: string; label: string; variant?: "default" | "outline" }) {
  const { pending, run } = useRedirectAction();
  return (
    <Button variant={variant} className="w-full" disabled={pending} onClick={() => run(() => startCheckoutAction(planKey))}>
      {pending ? "Opening checkout…" : label}
    </Button>
  );
}

export function ManageBillingButton() {
  const { pending, run } = useRedirectAction();
  return (
    <Button variant="outline" disabled={pending} onClick={() => run(openBillingPortalAction)}>
      {pending ? "Opening…" : "Manage billing"}
    </Button>
  );
}
