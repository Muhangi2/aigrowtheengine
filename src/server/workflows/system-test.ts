import "server-only";
import { z } from "zod";
import { SYSTEM_TEST_MODES, systemTestRequested } from "@/inngest/events";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { enqueueWorkflow } from "./workflow-run.service";

export const systemTestInputSchema = z.object({
  mode: z.enum(SYSTEM_TEST_MODES).default("succeed"),
  steps: z.number().int().min(1).max(10).default(4),
  delaySeconds: z.number().int().min(0).max(10).default(2),
});

/**
 * Queues the system test workflow. Admins and owners only. Every workflow
 * starts the same way: validate, check permission, enqueue, return the run.
 */
export async function startSystemTest(ctx: AuthContext, input: unknown) {
  authorize(ctx, "content:approve");
  const options = systemTestInputSchema.parse(input ?? {});
  return enqueueWorkflow(
    { kind: "user", ctx },
    {
      type: "SYSTEM_TEST",
      input: options,
      event: (envelope) => systemTestRequested.create({ ...envelope, ...options }),
    },
  );
}
