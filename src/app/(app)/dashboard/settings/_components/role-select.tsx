"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import type { MemberRole } from "@/generated/prisma/enums";
import { ROLE_LABELS, ROLES } from "@/server/auth/permissions";
import { changeMemberRoleAction, type ChangeRoleState } from "../actions";

export function RoleSelect({
  membershipId,
  role,
  memberName,
}: {
  membershipId: string;
  role: MemberRole;
  memberName: string;
}) {
  const [state, formAction, pending] = useActionState<ChangeRoleState, FormData>(
    changeMemberRoleAction,
    null,
  );

  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(`${memberName} is now ${ROLE_LABELS[state.data.role as MemberRole]}`);
    else toast.error(state.error.message);
  }, [state, memberName]);

  return (
    <form action={formAction}>
      <input type="hidden" name="membershipId" value={membershipId} />
      <label htmlFor={`role-${membershipId}`} className="sr-only">
        Role for {memberName}
      </label>
      <select
        id={`role-${membershipId}`}
        name="role"
        defaultValue={role}
        disabled={pending}
        // Submit as soon as a new role is picked.
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </select>
    </form>
  );
}
