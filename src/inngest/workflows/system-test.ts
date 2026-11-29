import "server-only";
import { NonRetriableError, RetryAfterError } from "inngest";
import { defineWorkflow } from "../define-workflow";
import { systemTestRequested } from "../events";

/**
 * A workflow that does no real work: it walks through a few steps,
 * reporting progress, and can simulate failures. Used to check that
 * queueing, status tracking, retries and failure recording all work.
 *
 * Modes:
 *   succeed        completes normally
 *   fail-once      the middle step fails on its first attempt, then succeeds on retry
 *   fail-always    the middle step fails every time; the run ends FAILED after retries
 *   non-retriable  the middle step fails permanently; no retries
 */
export const systemTestWorkflow = defineWorkflow({
  id: "system-test",
  name: "System test",
  type: "SYSTEM_TEST",
  event: systemTestRequested,
  retries: 2,
  concurrencyPerOrganization: 2,
  timeout: "10m",
  run: async ({ data, step, attempt }) => {
    const failAt = Math.ceil(data.steps / 2);
    const completed: string[] = [];

    for (let i = 1; i <= data.steps; i++) {
      const name = `step-${i}`;
      await step.run(
        name,
        () => {
          if (i === failAt) {
            if (data.mode === "non-retriable") {
              throw new NonRetriableError("Simulated permanent failure");
            }
            if (data.mode === "fail-always" || (data.mode === "fail-once" && attempt === 0)) {
              // Retry quickly instead of waiting for the default backoff.
              throw new RetryAfterError(`Simulated failure on attempt ${attempt + 1}`, "1s");
            }
          }
          return { step: i, at: new Date().toISOString() };
        },
        { progress: Math.round(((i - 1) / data.steps) * 100) },
      );
      completed.push(name);
      if (data.delaySeconds > 0 && i < data.steps) {
        await step.sleep(`pause-${i}`, `${data.delaySeconds}s`);
      }
    }

    return { mode: data.mode, completedSteps: completed.length };
  },
});
