"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import { changeMemberRole } from "@/server/members/member.service";

export type ChangeRoleState = ActionResult<{ role: string }> | null;

export async function changeMemberRoleAction(
  _prev: ChangeRoleState,
  formData: FormData,
): Promise<ChangeRoleState> {
  const result = await runAuthedAction("members:manage", async (ctx) => {
    const membership = await changeMemberRole(ctx, {
      membershipId: formData.get("membershipId"),
      role: formData.get("role"),
    });
    return { role: membership.role };
  });
  if (result.ok) revalidatePath("/dashboard/settings");
  return result;
}
