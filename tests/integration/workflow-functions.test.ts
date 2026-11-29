import { InngestTestEngine } from "@inngest/test";
import { NonRetriableError } from "inngest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { createLinkedOrganization } from "../helpers/identity";

const { systemTestWorkflow } = await import("@/inngest/workflows/system-test");
const { recordWorkflowFailure, toRetryableError } = await import("@/inngest/define-workflow");
const { NotFoundError, AppError } = await import("@/lib/errors");

const silentLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

async function queuedRun() {
  const org = await createLinkedOrganization();
  const run = await db.workflowRun.create({ data: { organizationId: org.id, type: "SYSTEM_TEST", input: {} } });
  return { org, run };
}

function engine(data: Record<string, unknown>, options: { attempt?: number } = {}) {
  return new InngestTestEngine({
    function: systemTestWorkflow,
    events: [{ name: "workflow/system-test.requested", data }],
    // Sleeps are mocked so tests don't wait.
    steps: Array.from({ length: 10 }, (_, i) => ({ id: `pause-${i + 1}`, handler: () => undefined })),
    transformCtx: options.attempt === undefined ? undefined : (ctx) => ({ ...ctx, attempt: options.attempt! }),
  });
}

describe("system test workflow", () => {
  it("runs every step and records success", async () => {
    const { org, run } = await queuedRun();
    const { result, error } = await engine({
      workflowRunId: run.id,
      organizationId: org.id,
      mode: "succeed",
      steps: 3,
      delaySeconds: 1,
    }).execute();

    expect(error).toBeUndefined();
    expect(result).toEqual({ mode: "succeed", completedSteps: 3 });
    const stored = await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } });
    expect(stored).toMatchObject({ status: "SUCCEEDED", progress: 100, output: { completedSteps: 3 } });
    expect(stored.externalRunId).toBeTruthy();
    expect(stored.startedAt).toBeInstanceOf(Date);
    expect(stored.finishedAt).toBeInstanceOf(Date);
  });

  it("fails the middle step on the first attempt and succeeds on retry", async () => {
    const { org, run } = await queuedRun();
    const data = { workflowRunId: run.id, organizationId: org.id, mode: "fail-once", steps: 3, delaySeconds: 0 };

    const first = await engine(data, { attempt: 0 }).execute();
    expect(first.error).toMatchObject({ message: "Simulated failure on attempt 1" });
    // Still running: Inngest will retry. Progress shows where it stopped.
    expect(await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
      status: "RUNNING",
      currentStep: "step-2",
      attempt: 1,
    });

    const retry = await engine(data, { attempt: 1 }).execute();
    expect(retry.error).toBeUndefined();
    expect(await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ status: "SUCCEEDED", attempt: 2 });
  });

  it("raises a non-retriable error for permanent failures", async () => {
    const { org, run } = await queuedRun();
    const { error } = await engine({
      workflowRunId: run.id,
      organizationId: org.id,
      mode: "non-retriable",
      steps: 2,
      delaySeconds: 0,
    }).execute();
    expect(error).toMatchObject({ name: "NonRetriableError", message: "Simulated permanent failure" });
  });

  it("stops without doing anything if the run was already finished or cancelled", async () => {
    const { org, run } = await queuedRun();
    await db.workflowRun.update({ where: { id: run.id }, data: { status: "CANCELLED" } });
    const { result } = await engine({ workflowRunId: run.id, organizationId: org.id, mode: "succeed", steps: 2, delaySeconds: 0 }).execute();
    expect(result).toEqual({ skipped: true });
    expect((await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe("CANCELLED");
  });

  it("refuses an event whose organization doesn't own the run, without retrying", async () => {
    const { run } = await queuedRun();
    const other = await createLinkedOrganization("Other");
    const { error } = await engine({ workflowRunId: run.id, organizationId: other.id, mode: "succeed", steps: 1, delaySeconds: 0 }).execute();
    expect(error).toMatchObject({ name: "NonRetriableError" });
    expect((await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe("QUEUED");
  });
});

describe("failure handling", () => {
  it("records the final error on the run", async () => {
    const { org, run } = await queuedRun();
    const recorded = await recordWorkflowFailure({
      envelope: { workflowRunId: run.id, organizationId: org.id },
      error: { name: "Error", message: "Simulated failure on attempt 3" },
      functionId: "ai-growth-engine-system-test",
      inngestRunId: "01JRUN",
      logger: silentLogger,
    });

    expect(recorded).toBe(true);
    const stored = await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } });
    expect(stored).toMatchObject({
      status: "FAILED",
      errorMessage: "Simulated failure on attempt 3",
      errorDetails: { errorName: "Error", functionId: "ai-growth-engine-system-test", inngestRunId: "01JRUN" },
    });
    expect(silentLogger.error).toHaveBeenCalled();
  });

  it("doesn't overwrite a run that already succeeded", async () => {
    const { org, run } = await queuedRun();
    await db.workflowRun.update({ where: { id: run.id }, data: { status: "SUCCEEDED" } });
    const recorded = await recordWorkflowFailure({
      envelope: { workflowRunId: run.id, organizationId: org.id },
      error: { message: "late" },
      functionId: "f",
      inngestRunId: "r",
      logger: silentLogger,
    });
    expect(recorded).toBe(false);
    expect((await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe("SUCCEEDED");
  });

  it("logs and ignores failures without a run envelope", async () => {
    expect(
      await recordWorkflowFailure({ envelope: {}, error: { message: "x" }, functionId: "f", inngestRunId: "r", logger: silentLogger }),
    ).toBe(false);
  });

  it("treats validation, permission and not-found errors as permanent", () => {
    expect(toRetryableError(new NotFoundError("Page"))).toBeInstanceOf(NonRetriableError);
    expect(toRetryableError(new AppError("FORBIDDEN", "no"))).toBeInstanceOf(NonRetriableError);
    const transient = new AppError("SERVICE_UNAVAILABLE", "down");
    expect(toRetryableError(transient)).toBe(transient);
    const network = new Error("ECONNRESET");
    expect(toRetryableError(network)).toBe(network);
  });
});
