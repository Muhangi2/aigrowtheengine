import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { createLinkedOrganization, createMember, resetIdentity, signInAs, signOut } from "../helpers/identity";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { inngest } = await import("@/inngest/client");
const { systemTestRequested } = await import("@/inngest/events");
const service = await import("@/server/workflows/workflow-run.service");
const { startSystemTest } = await import("@/server/workflows/system-test");
const runRoute = await import("@/app/api/workflow-runs/[runId]/route");
const listRoute = await import("@/app/api/workflow-runs/route");
const { startSystemTestAction } = await import("@/app/(app)/dashboard/activity/actions");

const send = vi.spyOn(inngest, "send");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
  send.mockReset();
  send.mockResolvedValue({ ids: ["evt_1"] } as never);
});

afterEach(() => vi.useRealTimers());

afterAll(async () => {
  await db.$disconnect();
});

async function setup(name = "Agency") {
  const org = await createLinkedOrganization(name);
  const admin = await createMember(org, "ADMIN");
  const editor = await createMember(org, "EDITOR");
  const viewer = await createMember(org, "VIEWER");
  return { org, admin, editor, viewer };
}

const testEvent = (envelope: { workflowRunId: string; organizationId: string }) =>
  systemTestRequested.create({ ...envelope, mode: "succeed", steps: 2, delaySeconds: 0 });

describe("enqueueWorkflow", () => {
  it("records a queued run and sends its event with the run ID as the event ID", async () => {
    const { org, admin } = await setup();
    const { run, deduplicated } = await service.enqueueWorkflow(
      { kind: "user", ctx: admin.ctx },
      { type: "SYSTEM_TEST", input: { mode: "succeed" }, event: testEvent },
    );

    expect(deduplicated).toBe(false);
    const stored = await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } });
    expect(stored).toMatchObject({ status: "QUEUED", type: "SYSTEM_TEST", trigger: "USER", triggeredById: admin.user.id, organizationId: org.id });

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({
      id: `workflow-run-${run.id}`,
      name: "workflow/system-test.requested",
      data: { workflowRunId: run.id, organizationId: org.id },
    });
  });

  it("returns the existing run instead of starting a duplicate with the same idempotency key", async () => {
    const { admin } = await setup();
    const options = { type: "SYSTEM_TEST" as const, input: {}, event: testEvent, idempotencyKey: "generate:page-1" };

    const first = await service.enqueueWorkflow({ kind: "user", ctx: admin.ctx }, options);
    const second = await service.enqueueWorkflow({ kind: "user", ctx: admin.ctx }, options);

    expect(second).toEqual({ run: { id: first.run.id, status: "QUEUED" }, deduplicated: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(await db.workflowRun.count()).toBe(1);
  });

  it("scopes idempotency keys to the organization", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const options = { type: "SYSTEM_TEST" as const, input: {}, event: testEvent, idempotencyKey: "same-key" };
    await service.enqueueWorkflow({ kind: "user", ctx: a.admin.ctx }, options);
    const other = await service.enqueueWorkflow({ kind: "user", ctx: b.admin.ctx }, options);
    expect(other.deduplicated).toBe(false);
  });

  it("allows a retry with the same key once the earlier run failed", async () => {
    const { org, admin } = await setup();
    const options = { type: "SYSTEM_TEST" as const, input: {}, event: testEvent, idempotencyKey: "sync:site-1" };
    const first = await service.enqueueWorkflow({ kind: "user", ctx: admin.ctx }, options);
    await service.markRunFailed(first.run.id, org.id, { message: "boom" });

    const retry = await service.enqueueWorkflow({ kind: "user", ctx: admin.ctx }, options);

    expect(retry.deduplicated).toBe(false);
    expect(retry.run.id).not.toBe(first.run.id);
    const old = await db.workflowRun.findUniqueOrThrow({ where: { id: first.run.id } });
    expect(old.idempotencyKey).toBe(`sync:site-1#superseded-${first.run.id}`);
  });

  it("marks the run failed and reports a clear error if the event can't be sent", async () => {
    const { admin } = await setup();
    send.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));

    await expect(
      service.enqueueWorkflow({ kind: "user", ctx: admin.ctx }, { type: "SYSTEM_TEST", input: {}, event: testEvent }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", status: 503 });

    const run = await db.workflowRun.findFirstOrThrow();
    expect(run.status).toBe("FAILED");
    expect(run.errorMessage).toBe("The job couldn't be queued");
    expect(run.errorDetails).toMatchObject({ stage: "enqueue", error: { message: "connect ECONNREFUSED" } });
  });

  it("records system-triggered runs without a user", async () => {
    const { org } = await setup();
    const { run } = await service.enqueueWorkflow(
      { kind: "system", organizationId: org.id, trigger: "SCHEDULE" },
      { type: "SYSTEM_TEST", input: {}, event: testEvent },
    );
    expect(await db.workflowRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ trigger: "SCHEDULE", triggeredById: null });
  });
});

describe("status transitions", () => {
  async function queuedRun() {
    const { org, admin } = await setup();
    const { run } = await service.enqueueWorkflow({ kind: "user", ctx: admin.ctx }, { type: "SYSTEM_TEST", input: {}, event: testEvent });
    return { org, admin, runId: run.id };
  }

  it("moves queued → running → succeeded", async () => {
    const { org, runId } = await queuedRun();
    expect(await service.markRunStarted(runId, org.id, { externalRunId: "inngest-run-1", attempt: 1 })).toBe(true);
    await service.markRunProgress(runId, org.id, { step: "step-1", progress: 150 });
    let run = await db.workflowRun.findUniqueOrThrow({ where: { id: runId } });
    expect(run).toMatchObject({ status: "RUNNING", externalRunId: "inngest-run-1", currentStep: "step-1", progress: 100 });
    expect(run.startedAt).toBeInstanceOf(Date);

    expect(await service.markRunSucceeded(runId, org.id, { pages: 1 })).toBe(true);
    run = await db.workflowRun.findUniqueOrThrow({ where: { id: runId } });
    expect(run).toMatchObject({ status: "SUCCEEDED", progress: 100, currentStep: null, output: { pages: 1 } });
    expect(run.finishedAt).toBeInstanceOf(Date);
  });

  it("never leaves a finished state, so late updates from retries can't overwrite results", async () => {
    const { org, runId } = await queuedRun();
    await service.markRunStarted(runId, org.id, { externalRunId: "r", attempt: 1 });
    await service.markRunSucceeded(runId, org.id, {});

    expect(await service.markRunFailed(runId, org.id, { message: "late failure" })).toBe(false);
    expect(await service.markRunStarted(runId, org.id, { externalRunId: "r2", attempt: 2 })).toBe(false);
    await service.markRunProgress(runId, org.id, { step: "late", progress: 10 });

    expect(await db.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({
      status: "SUCCEEDED",
      progress: 100,
      externalRunId: "r",
      errorMessage: null,
    });
  });

  it("keeps the highest attempt, since Inngest counts attempts per step", async () => {
    const { org, runId } = await queuedRun();
    await service.markRunStarted(runId, org.id, { externalRunId: "r", attempt: 1 });
    await service.markRunProgress(runId, org.id, { step: "step-2", attempt: 2 }); // step-2 retried
    await service.markRunProgress(runId, org.id, { step: "step-3", attempt: 1 }); // next step starts at 1 again
    expect(await db.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({ currentStep: "step-3", attempt: 2 });
  });

  it("keeps the original start time when a run restarts", async () => {
    const { org, runId } = await queuedRun();
    await service.markRunStarted(runId, org.id, { externalRunId: "r", attempt: 1 });
    const first = (await db.workflowRun.findUniqueOrThrow({ where: { id: runId } })).startedAt;
    await service.markRunStarted(runId, org.id, { externalRunId: "r", attempt: 2 });
    expect((await db.workflowRun.findUniqueOrThrow({ where: { id: runId } })).startedAt).toEqual(first);
  });

  it("ignores updates that name a different organization", async () => {
    const { runId } = await queuedRun();
    const other = await createLinkedOrganization("Other");
    await expect(service.markRunStarted(runId, other.id, { externalRunId: "x", attempt: 1 })).rejects.toMatchObject({
      name: "NotFoundError",
    });
    expect(await service.markRunSucceeded(runId, other.id, {})).toBe(false);
    expect((await db.workflowRun.findUniqueOrThrow({ where: { id: runId } })).status).toBe("QUEUED");
  });

  it("fails runs that were never picked up or stopped responding", async () => {
    const { org, admin } = await setup();
    const make = () => service.enqueueWorkflow({ kind: "user", ctx: admin.ctx }, { type: "SYSTEM_TEST", input: {}, event: testEvent });
    const stuckQueued = (await make()).run.id;
    const stuckRunning = (await make()).run.id;
    const healthy = (await make()).run.id;
    await service.markRunStarted(stuckRunning, org.id, { externalRunId: "r", attempt: 1 });

    const old = new Date(Date.now() - 3 * 60 * 60_000);
    await db.$executeRaw`UPDATE workflow_runs SET created_at = ${old}, updated_at = ${old} WHERE id IN (${stuckQueued}::uuid, ${stuckRunning}::uuid)`;

    expect(await service.failStuckRuns()).toEqual({ queued: 1, running: 1 });
    const byId = Object.fromEntries((await db.workflowRun.findMany()).map((r) => [r.id, r]));
    expect(byId[stuckQueued]).toMatchObject({ status: "FAILED", errorMessage: "The job was never started" });
    expect(byId[stuckRunning]).toMatchObject({ status: "FAILED", errorMessage: "The job stopped responding" });
    expect(byId[healthy].status).toBe("QUEUED");
  });
});

describe("reading status (frontend)", () => {
  it("returns a safe summary without the raw input", async () => {
    const { admin } = await setup();
    const { run } = await service.enqueueWorkflow(
      { kind: "user", ctx: admin.ctx },
      { type: "SYSTEM_TEST", input: { secret: "do-not-show" }, event: testEvent },
    );
    const dto = await service.getWorkflowRun(admin.ctx, run.id);
    expect(dto).toMatchObject({ id: run.id, type: "SYSTEM_TEST", status: "QUEUED", progress: 0, durationMs: null });
    expect(JSON.stringify(dto)).not.toContain("do-not-show");
  });

  it("hides other organizations' runs", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const { run } = await service.enqueueWorkflow({ kind: "user", ctx: b.admin.ctx }, { type: "SYSTEM_TEST", input: {}, event: testEvent });

    await expect(service.getWorkflowRun(a.admin.ctx, run.id)).rejects.toMatchObject({ name: "NotFoundError" });
    expect(await service.listWorkflowRuns(a.viewer.ctx)).toEqual([]);
    expect(await service.listWorkflowRuns(b.viewer.ctx)).toHaveLength(1);
  });

  it("serves status over the API with auth and tenant checks", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const { run } = await service.enqueueWorkflow({ kind: "user", ctx: a.admin.ctx }, { type: "SYSTEM_TEST", input: {}, event: testEvent });
    const call = (runId: string) =>
      runRoute.GET(new Request(`http://localhost/api/workflow-runs/${runId}`), { params: Promise.resolve({ runId }) });

    signOut();
    expect((await call(run.id)).status).toBe(401);

    signInAs(b.viewer.externalUserId, b.org.externalId);
    expect((await call(run.id)).status).toBe(404);

    signInAs(a.viewer.externalUserId, a.org.externalId);
    const response = await call(run.id);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).data).toMatchObject({ id: run.id, status: "QUEUED" });

    const list = await listRoute.GET(new Request("http://localhost/api/workflow-runs?status=QUEUED"), { params: Promise.resolve({}) });
    expect((await list.json()).data).toHaveLength(1);
  });
});

describe("starting the system test", () => {
  it("is limited to admins and owners", async () => {
    const { admin, editor, org } = await setup();
    await expect(startSystemTest(editor.ctx, {})).rejects.toMatchObject({ name: "ForbiddenError" });
    await expect(startSystemTest(admin.ctx, { mode: "fail-once" })).resolves.toMatchObject({ deduplicated: false });

    signInAs(editor.externalUserId, org.externalId);
    expect(await startSystemTestAction({})).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("returns immediately with a run ID; the work happens in the background", async () => {
    const { admin, org } = await setup();
    signInAs(admin.externalUserId, org.externalId);
    const result = await startSystemTestAction({ mode: "succeed" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((await db.workflowRun.findUniqueOrThrow({ where: { id: result.data.runId } })).status).toBe("QUEUED");
    }
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid options", async () => {
    const { admin } = await setup();
    await expect(startSystemTest(admin.ctx, { mode: "explode" })).rejects.toMatchObject({ name: "ZodError" });
    expect(send).not.toHaveBeenCalled();
  });
});
