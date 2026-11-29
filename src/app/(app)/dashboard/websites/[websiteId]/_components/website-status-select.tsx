"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setWebsiteStatusAction } from "../../actions";

const LABELS = { ACTIVE: "Active", PAUSED: "Paused", ARCHIVED: "Archived" } as const;
type Status = keyof typeof LABELS;

/** Only active websites count toward the plan's website limit. */
export function WebsiteStatusSelect({ websiteId, status }: { websiteId: string; status: Status }) {
  const [value, setValue] = useState<Status>(status);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="website-status" className="text-sm text-muted-foreground">
        Status
      </label>
      <select
        id="website-status"
        value={value}
        disabled={pending}
        aria-describedby="website-status-help"
        onChange={(event) => {
          const next = event.currentTarget.value as Status;
          const previous = value;
          setValue(next);
          startTransition(async () => {
            const result = await setWebsiteStatusAction(websiteId, next);
            if (result.ok) toast.success(`Website ${LABELS[next].toLowerCase()}`);
            else {
              setValue(previous); // the change didn't happen
              toast.error(result.error.message);
            }
          });
        }}
        className="h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        {(Object.keys(LABELS) as Status[]).map((s) => (
          <option key={s} value={s}>
            {LABELS[s]}
          </option>
        ))}
      </select>
      <span id="website-status-help" className="sr-only">
        Only active websites count toward your plan&apos;s website limit.
      </span>
    </div>
  );
}
