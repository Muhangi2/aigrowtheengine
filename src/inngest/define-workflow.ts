import "server-only";
import { reportError } from "@/lib/monitoring";
import { NonRetriableError, type EventType, type Logger, type StandardSchemaV1 } from "inngest";
import { ZodError, type z } from "zod";
import type { WorkflowType } from "@/generated/prisma/enums";
import { isAppError, type ErrorCode } from "@/lib/errors";
import { isAiProviderError } from "@/server/ai/errors";
import { isWordPressError } from "@/server/wordpress/errors";
import { isGoogleApiError } from "@/server/google/errors";
import {
  markRunFailed,
  markRunProgress,
  markRunStarted,
  markRunSucceeded,
} from "@/server/workflows/workflow-run.service";
import { inngest } from "./client";
import type { WorkflowEnvelope } from "./events";

/**
 * The standard shape for every background workflow. A workflow defined
 * with this gets, without writing it each time:
 *
 *   Status tracking   the WorkflowRun row moves QUEUED → RUNNING →
 *                     SUCCEEDED / FAILED, with current step and progress
 *   Retries           each step retries independently (default 3 times),
 *                     with Inngest's exponential backoff
 *   Failure handling  after the last retry, the error is recorded on the run;
 *                     "permanent" errors (validation, not found, forbidden)
 *                     skip retries entirely
 *   Idempotency       one execution per WorkflowRun (function idempotency on
 *                     workflowRunId); completed steps never re-run on retry
 *   Fairness          concurrency is limited per organisation, so one agency
 *                     can't starve the others
 *   Logging           start, completion and failure, with run context
 *
 * Rules for workflow code:
 *   - Put every side effect (DB write, API call, AI request) inside
 *     `step.run`. Code outside steps re-executes on every invocation.
 *   - Make each step safe to repeat: a step can run again if it fails after
 *     its side effect landed. Use idempotency keys (e.g. one page version per
 *     run, usage entries keyed by run + step).
 *   - Step names must be unique within a run, and step results must be
 *     JSON-serialisable.
 */

/** A Zod schema for a workflow event: includes the envelope, usable by Inngest. */
type WorkflowSchema = z.ZodType<WorkflowEnvelope> & StandardSchemaV1<Record<string, unknown>>;

type RetryCount = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type WorkflowStepTools = {
  /**
   * A durable, retried step. Its result is saved; on retry or replay the
   * saved result is returned without running `fn` again. `progress`
   * (0–100) is shown in the UI while the step runs.
   */
  run<T>(name: string, fn: () => Promise<T> | T, options?: { progress?: number }): Promise<T>;
  /** Durable sleep: frees the worker; the run resumes later. */
  sleep(name: string, duration: string | number): Promise<void>;
};

export type WorkflowContext<TData> = {
  data: TData;
  step: WorkflowStepTools;
  logger: Logger;
  /** Inngest's run ID (for linking to its dashboard). */
  inngestRunId: string;
  /** Zero-based attempt of the step currently executing. */
  attempt: number;
};

export type WorkflowDefinition<TName extends string, TSchema extends WorkflowSchema, TResult> = {
  /** Stable function ID. Never rename: Inngest keys history and state on it. */
  id: string;
  name: string;
  type: WorkflowType;
  event: EventType<TName, TSchema>;
  retries?: RetryCount;
  /** Max concurrent runs of this workflow per organisation. Default 5. */
  concurrencyPerOrganization?: number;
  /** Fail the run if it hasn't finished in this time. Default "30m". */
  timeout?: `${number}${"s" | "m" | "h"}`;
  run: (ctx: WorkflowContext<z.infer<TSchema>>) => Promise<TResult>;
  /**
   * Extra clean-up after the run has failed for good (e.g. put the page it
   * was working on into a FAILED state). Runs after the failure is recorded.
   */
  onFailed?: (args: { data: z.infer<TSchema>; error: { name?: string; message?: string } }) => Promise<void>;
};

/** Errors that will fail the same way however often they're retried. */
const PERMANENT_ERROR_CODES: ErrorCode[] = [
  "BAD_REQUEST",
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "QUOTA_EXCEEDED",
  "PAYMENT_REQUIRED",
];

export function toRetryableError(error: unknown): unknown {
  if (error instanceof NonRetriableError) return error;
  // AI errors say whether retrying can help (rate limit: yes; bad API key or refusal: no).
  if (isAiProviderError(error) || isWordPressError(error) || isGoogleApiError(error)) {
    return error.retryable ? error : new NonRetriableError(error.message, { cause: error });
  }
  if (isAppError(error) && PERMANENT_ERROR_CODES.includes(error.code)) {
    return new NonRetriableError(error.message, { cause: error });
  }
  if (error instanceof ZodError) {
    return new NonRetriableError(`Invalid data: ${error.issues[0]?.message ?? "validation failed"}`, { cause: error });
  }
  return error;
}

/** Records a workflow's final failure on its run. Exported for tests. */
export async function recordWorkflowFailure(args: {
  envelope: Partial<WorkflowEnvelope>;
  error: { name?: string; message?: string };
  functionId: string;
  inngestRunId: string;
  logger: Logger;
}) {
  const { envelope, error, functionId, inngestRunId, logger } = args;
  if (!envelope.workflowRunId || !envelope.organizationId) {
    logger.error({ functionId, inngestRunId }, "Workflow failed without a run envelope");
    return false;
  }
  const recorded = await markRunFailed(envelope.workflowRunId, envelope.organizationId, {
    message: error.message || "The job failed",
    details: { errorName: error.name ?? "Error", functionId, inngestRunId },
  });
  logger.error(
    { workflowRunId: envelope.workflowRunId, organizationId: envelope.organizationId, functionId, inngestRunId, error: error.message },
    "Workflow failed",
  );
  await reportError(Object.assign(new Error(error.message || "The job failed"), { name: error.name ?? "Error" }), {
    source: "workflow",
    functionId,
    workflowRunId: envelope.workflowRunId,
    organizationId: envelope.organizationId,
  });
  return recorded;
}

export function defineWorkflow<TName extends string, TSchema extends WorkflowSchema, TResult>(
  definition: WorkflowDefinition<TName, TSchema, TResult>,
) {
  return inngest.createFunction(
    {
      id: definition.id,
      name: definition.name,
      triggers: [{ event: definition.event }],
      retries: definition.retries ?? 3,
      // One execution per WorkflowRun, even if its event is sent twice.
      idempotency: "event.data.workflowRunId",
      concurrency: { key: "event.data.organizationId", limit: definition.concurrencyPerOrganization ?? 5 },
      timeouts: { start: "1h", finish: definition.timeout ?? "30m" },
      onFailure: async ({ event, error, step, logger }) => {
        const original = (event.data.event?.data ?? {}) as Partial<WorkflowEnvelope>;
        await step.run("record-failure", () =>
          recordWorkflowFailure({
            envelope: original,
            error,
            functionId: event.data.function_id,
            inngestRunId: event.data.run_id,
            logger,
          }),
        );
        if (definition.onFailed && original.workflowRunId && original.organizationId) {
          await step.run("after-failure", () =>
            definition.onFailed!({ data: original as z.infer<TSchema>, error: { name: error.name, message: error.message } }),
          );
        }
      },
    },
    async ({ event, step, runId, attempt, logger }) => {
      const data = event.data as z.infer<TSchema>;
      const { workflowRunId, organizationId } = data;
      const log = { workflowRunId, organizationId, type: definition.type, inngestRunId: runId };

      const started = await step.run("workflow:start", async () => {
        try {
          return await markRunStarted(workflowRunId, organizationId, { externalRunId: runId, attempt: attempt + 1 });
        } catch (error) {
          throw toRetryableError(error);
        }
      });
      if (!started) {
        logger.info(log, "Workflow skipped: run already finished or cancelled");
        return { skipped: true } as const;
      }
      logger.info(log, `Workflow started: ${definition.name}`);

      const tools: WorkflowStepTools = {
        run: async <T,>(name: string, fn: () => Promise<T> | T, options?: { progress?: number }) =>
          (await step.run(name, async () => {
            await markRunProgress(workflowRunId, organizationId, { step: name, progress: options?.progress, attempt: attempt + 1 });
            try {
              return await fn();
            } catch (error) {
              logger.warn({ ...log, step: name, attempt: attempt + 1, error: error instanceof Error ? error.message : String(error) }, "Workflow step failed");
              throw toRetryableError(error);
            }
          })) as T,
        sleep: async (name, duration) => {
          await step.sleep(name, duration);
        },
      };

      const result = await definition.run({ data, step: tools, logger, inngestRunId: runId, attempt });

      await step.run("workflow:complete", () => markRunSucceeded(workflowRunId, organizationId, result));
      logger.info(log, `Workflow succeeded: ${definition.name}`);
      return result;
    },
  );
}
