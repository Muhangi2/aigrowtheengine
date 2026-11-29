"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OpportunityPriority, OpportunityStatus } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/forms/native-select";
import { PRIORITY_LABELS, STATUS_ACTIONS, STATUS_LABELS, STATUS_TRANSITIONS } from "@/lib/opportunities/status";
import { changeOpportunityPriorityAction, changeOpportunityStatusAction } from "../../actions";

const priorityOptions = Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label }));

/** Status buttons for the allowed next steps, and a priority picker. Admins and owners only. */
export function WorkflowControls({
  opportunityId,
  status,
  priority,
}: {
  opportunityId: string;
  status: OpportunityStatus;
  priority: OpportunityPriority;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: { message: string } }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(success);
        router.refresh();
      } else {
        toast.error(result.error?.message ?? "Something went wrong");
      }
    });
  }

  const next = STATUS_TRANSITIONS[status];
  // The forward step is the primary button; the rest are secondary.
  const [primary, ...others] = next;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Move to</p>
        <div className="flex flex-wrap gap-2">
          {primary && (
            <Button
              disabled={pending}
              onClick={() =>
                run(() => changeOpportunityStatusAction(opportunityId, primary), `Marked ${STATUS_LABELS[primary].toLowerCase()}`)
              }
            >
              {STATUS_ACTIONS[primary]}
            </Button>
          )}
          {others.map((s) => (
            <Button
              key={s}
              variant="outline"
              disabled={pending}
              onClick={() => run(() => changeOpportunityStatusAction(opportunityId, s), `Marked ${STATUS_LABELS[s].toLowerCase()}`)}
            >
              {STATUS_ACTIONS[s]}
            </Button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5 sm:w-40">
        <label htmlFor="priority-select" className="text-xs font-medium text-muted-foreground">
          Priority
        </label>
        <NativeSelect
          id="priority-select"
          value={priority}
          disabled={pending}
          options={priorityOptions}
          onChange={(e) => {
            const value = e.target.value as OpportunityPriority;
            run(() => changeOpportunityPriorityAction(opportunityId, value), `Priority set to ${PRIORITY_LABELS[value].toLowerCase()}`);
          }}
        />
      </div>
    </div>
  );
}
