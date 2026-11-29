import "server-only";
import type { SendEventPayload } from "inngest";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { WorkflowStatus, WorkflowTrigger, WorkflowType } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { logger, serializeError } from "@/lib/logger";
import { TERMINAL_STATUSES, type WorkflowRunDto } from "@/lib/workflows/labels";
import { inngest } from "@/inngest/client";
import type { WorkflowEnvelope } from "@/inngest/events";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";

/**
 * The database side of background workflows. Every workflow execution has a
 * WorkflowRun row: created QUEUED when requested, moved to RUNNING /
 * SUCCEEDED / FAILED by the workflow itself. The UI reads status from here,
 * never from Inngest directly.
 *
 * Status changes are guarded: a run never leaves a terminal state, so a
 * late or repeated update (from a retry or replay) can't overwrite a result.
 */

const ACTIVE: WorkflowStatus[] = ["QUEUED", "RUNNING"];

/** Who is starting a workflow: a member, or the system (cron, webhook). */
export type WorkflowActor =
  | { kind: "user"; ctx: AuthContext }
  | { kind: "system"; organizationId: string; trigger?: Extract<WorkflowTrigger, "SCHEDULE" | "SYSTEM"> };

export type EnqueueOptions = {
  type: WorkflowType;
  /** Builds the event to send, given the envelope (run ID + organisation). */
  event: (envelope: WorkflowEnvelope) => SendEventPayload;
  input: Prisma.InputJsonValue;
  websiteId?: string;
  pageId?: string;
  /**
   * Prevents duplicate jobs: while a run with this key is queued, running or
   * succeeded, requesting it again returns that run instead of starting
   * another. Scoped to the organisation. A failed or cancelled run can be
   * retried with the same key.
   */
  idempotencyKey?: string;
  /**
   * When false, a SUCCEEDED run doesn't block a new one with the same key
   * (only queued or running runs do). Use for work that may legitimately be
   * repeated, such as regenerating a page. Default true.
   */
  reuseCompleted?: boolean;
};

export type EnqueueResult = { run: { id: string; status: WorkflowStatus }; deduplicated: boolean };

/**
 * Records a run and sends its event. Returns immediately; the work happens
 * in the background. Request handlers should call this and return the run
 * ID, never do long work themselves.
 */
export async function enqueueWorkflow(actor: WorkflowActor, options: EnqueueOptions): Promise<EnqueueResult> {
  const organizationId = actor.kind === "user" ? actor.ctx.organizationId : actor.organizationId;
  const db = getDb();

  const created = await createRun(organizationId, actor, options);
  if ("existing" in created) return { run: created.existing, deduplicated: true };
  const run = created.run;

  try {
    await inngest.send({
      ...options.event({ workflowRunId: run.id, organizationId }),
      // Inngest ignores a repeated event ID for 24 hours, so a resend after a
      // network blip can't start a second execution of the same run.
      id: `workflow-run-${run.id}`,
    });
  } catch (error) {
    logger.error("Failed to send workflow event", { workflowRunId: run.id, type: options.type, error: serializeError(error) });
    await markRunFailed(run.id, organizationId, {
      message: "The job couldn't be queued",
      details: { stage: "enqueue", error: errorSummary(error) },
    });
    throw new AppError("SERVICE_UNAVAILABLE", "The background job couldn't be started. Try again shortly.", { cause: error });
  }

  logger.info("Workflow queued", { workflowRunId: run.id, type: options.type, organizationId });
  return { run: await db.workflowRun.findUniqueOrThrow({ where: { id: run.id }, select: { id: true, status: true } }), deduplicated: false };
}

async function createRun(
  organizationId: string,
  actor: WorkflowActor,
  options: EnqueueOptions,
): Promise<{ run: { id: string; status: WorkflowStatus } } | { existing: { id: string; status: WorkflowStatus } }> {
  const db = getDb();
  const data = {
    organizationId,
    type: options.type,
    status: "QUEUED" as const,
    trigger: actor.kind === "user" ? ("USER" as const) : (actor.trigger ?? "SYSTEM"),
    triggeredById: actor.kind === "user" ? actor.ctx.userId : null,
    websiteId: options.websiteId,
    pageId: options.pageId,
    input: options.input,
    idempotencyKey: options.idempotencyKey,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return { run: await db.workflowRun.create({ data, select: { id: true, status: true } }) };
    } catch (error) {
      if (!options.idempotencyKey || !isUniqueViolation(error)) throw error;
      const existing = await db.workflowRun.findUnique({
        where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: options.idempotencyKey } },
        select: { id: true, status: true },
      });
      if (!existing) continue; // freed between our insert and lookup; try again
      const releasable: WorkflowStatus[] =
        options.reuseCompleted === false ? ["FAILED", "CANCELLED", "SUCCEEDED"] : ["FAILED", "CANCELLED"];
      if (!releasable.includes(existing.status)) return { existing };
      // The earlier run is finished: release its key so this request can run.
      await db.workflowRun.updateMany({
        where: { id: existing.id, status: { in: releasable } },
        data: { idempotencyKey: `${options.idempotencyKey}#superseded-${existing.id}` },
      });
    }
  }
  throw new AppError("CONFLICT", "This job is already being started. Try again in a moment.");
}

// --- Status transitions (called from inside workflows) ----------------------

/**
 * Marks a run as running. Returns false if it's already finished (e.g.
 * cancelled while queued), in which case the workflow should stop.
 */
export async function markRunStarted(
  runId: string,
  organizationId: string,
  info: { externalRunId: string; attempt: number },
): Promise<boolean> {
  const db = getDb();
  const run = await db.workflowRun.findFirst({ where: { id: runId, organizationId }, select: { status: true, startedAt: true } });
  if (!run) throw new NotFoundError("Workflow run");
  if (!ACTIVE.includes(run.status)) return false;

  await db.workflowRun.updateMany({
    where: { id: runId, organizationId, status: { in: ACTIVE } },
    data: {
      status: "RUNNING",
      startedAt: run.startedAt ?? new Date(),
      externalRunId: info.externalRunId,
    },
  });
  await raiseAttempt(runId, organizationId, info.attempt);
  return true;
}

/**
 * Records the highest attempt seen. Inngest counts attempts per step, so a
 * step after a retried one starts again at 1; the run keeps the maximum.
 */
async function raiseAttempt(runId: string, organizationId: string, attempt: number) {
  await getDb().workflowRun.updateMany({
    where: { id: runId, organizationId, status: { in: ACTIVE }, attempt: { lt: attempt } },
    data: { attempt },
  });
}

export async function markRunProgress(
  runId: string,
  organizationId: string,
  update: { step: string; progress?: number; attempt?: number },
) {
  await getDb().workflowRun.updateMany({
    where: { id: runId, organizationId, status: "RUNNING" },
    data: {
      currentStep: update.step,
      ...(update.progress !== undefined ? { progress: clampProgress(update.progress) } : {}),
    },
  });
  if (update.attempt !== undefined) await raiseAttempt(runId, organizationId, update.attempt);
}

export async function markRunSucceeded(runId: string, organizationId: string, output: unknown) {
  const { count } = await getDb().workflowRun.updateMany({
    where: { id: runId, organizationId, status: { in: ACTIVE } },
    data: {
      status: "SUCCEEDED",
      progress: 100,
      currentStep: null,
      finishedAt: new Date(),
      output: toJson(output),
      errorMessage: null,
      errorDetails: Prisma.DbNull,
    },
  });
  return count > 0;
}

export async function markRunFailed(
  runId: string,
  organizationId: string,
  failure: { message: string; details?: Record<string, unknown> },
) {
  const { count } = await getDb().workflowRun.updateMany({
    where: { id: runId, organizationId, status: { in: ACTIVE } },
    data: {
      status: "FAILED",
      finishedAt: new Date(),
      errorMessage: failure.message.slice(0, 1000),
      errorDetails: toJson(failure.details ?? {}),
    },
  });
  return count > 0;
}

/**
 * Safety net, run on a schedule: fails runs that were never picked up, or
 * that stopped reporting (e.g. hit a timeout, which doesn't trigger the
 * failure handler).
 */
export async function failStuckRuns(now = new Date(), limits = { queuedMinutes: 120, runningMinutes: 120 }) {
  const db = getDb();
  const queuedBefore = new Date(now.getTime() - limits.queuedMinutes * 60_000);
  const runningBefore = new Date(now.getTime() - limits.runningMinutes * 60_000);

  const [queued, running] = await Promise.all([
    db.workflowRun.updateMany({
      where: { status: "QUEUED", createdAt: { lt: queuedBefore } },
      data: {
        status: "FAILED",
        finishedAt: now,
        errorMessage: "The job was never started",
        errorDetails: { reason: "stuck_queued", thresholdMinutes: limits.queuedMinutes },
      },
    }),
    db.workflowRun.updateMany({
      where: { status: "RUNNING", updatedAt: { lt: runningBefore } },
      data: {
        status: "FAILED",
        finishedAt: now,
        errorMessage: "The job stopped responding",
        errorDetails: { reason: "stuck_running", thresholdMinutes: limits.runningMinutes },
      },
    }),
  ]);
  return { queued: queued.count, running: running.count };
}

// --- Queries for the frontend ----------------------------------------------

const dtoSelect = {
  id: true,
  type: true,
  status: true,
  progress: true,
  currentStep: true,
  attempt: true,
  errorMessage: true,
  createdAt: true,
  startedAt: true,
  finishedAt: true,
  website: { select: { id: true, name: true } },
} satisfies Prisma.WorkflowRunSelect;

type DtoRow = Prisma.WorkflowRunGetPayload<{ select: typeof dtoSelect }>;

export function toWorkflowRunDto(run: DtoRow): WorkflowRunDto {
  return {
    id: run.id,
    type: run.type,
    status: run.status,
    progress: run.progress,
    currentStep: run.currentStep,
    attempt: run.attempt,
    errorMessage: run.errorMessage,
    website: run.website,
    createdAt: run.createdAt.toISOString(),
    startedAt: run.startedAt?.toISOString() ?? null,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    durationMs: run.startedAt && run.finishedAt ? run.finishedAt.getTime() - run.startedAt.getTime() : null,
  };
}

export async function getWorkflowRun(ctx: AuthContext, runId: string): Promise<WorkflowRunDto> {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(runId).success) throw new NotFoundError("Workflow run");
  const run = await getDb().workflowRun.findFirst({
    where: { id: runId, organizationId: ctx.organizationId },
    select: dtoSelect,
  });
  if (!run) throw new NotFoundError("Workflow run");
  return toWorkflowRunDto(run);
}

const listFiltersSchema = z.object({
  status: z.enum(["QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED"]).optional().catch(undefined),
  type: z.string().optional().catch(undefined),
  limit: z.coerce.number().int().min(1).max(100).default(50).catch(50),
});

export async function listWorkflowRuns(ctx: AuthContext, rawFilters: unknown = {}): Promise<WorkflowRunDto[]> {
  authorize(ctx, "content:view");
  const filters = listFiltersSchema.parse(rawFilters);
  const runs = await getDb().workflowRun.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.type ? { type: filters.type as WorkflowType } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: filters.limit,
    select: dtoSelect,
  });
  return runs.map(toWorkflowRunDto);
}

export const hasActiveRuns = (runs: WorkflowRunDto[]) => runs.some((r) => !TERMINAL_STATUSES.includes(r.status));

// --- helpers ------------------------------------------------------------------

function clampProgress(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** JSON-safe copy (drops undefined, functions, BigInt → string). */
function toJson(value: unknown): Prisma.InputJsonValue {
  if (value === undefined || value === null) return {};
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

function errorSummary(error: unknown) {
  return error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) };
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
