"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import { startSystemTest } from "@/server/workflows/system-test";

/** Queues the test workflow and returns at once with the run ID. */
export async function startSystemTestAction(values: unknown): Promise<ActionResult<{ runId: string }>> {
  const result = await runAuthedAction("content:approve", async (ctx) => {
    const { run } = await startSystemTest(ctx, values);
    return { runId: run.id };
  });
  if (result.ok) revalidatePath("/dashboard/activity");
  return result;
}
