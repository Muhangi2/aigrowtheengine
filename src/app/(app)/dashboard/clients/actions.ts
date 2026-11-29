"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import { createWorkspace, updateWorkspace } from "@/server/workspaces/workspace.service";

/*
 * Server Actions are public endpoints: arguments come straight from the
 * browser. They're passed to services, which validate them and scope every
 * query to the session's organisation. An organizationId in `values` is
 * stripped by validation and never used.
 */

export async function createWorkspaceAction(values: unknown): Promise<ActionResult<{ id: string }>> {
  const result = await runAuthedAction("workspaces:manage", async (ctx) => {
    const workspace = await createWorkspace(ctx, values);
    return { id: workspace.id };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function updateWorkspaceAction(
  workspaceId: string,
  values: unknown,
): Promise<ActionResult<{ id: string }>> {
  const result = await runAuthedAction("workspaces:manage", async (ctx) => {
    const workspace = await updateWorkspace(ctx, String(workspaceId), values);
    return { id: workspace.id };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}
