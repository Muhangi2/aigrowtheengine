/**
 * End-to-end check of the background job system against a running app and
 * Inngest dev server. Development only.
 *
 *   1. npm run dev                 (the app, on port 3000)
 *   2. npm run inngest:dev         (Inngest dev server, port 8288)
 *   3. npm run workflows:verify
 *
 * Queues one system-test job per scenario through the real enqueue path,
 * waits for each to finish, checks the outcome, then deletes its test data.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { systemTestRequested, type SystemTestMode } from "@/inngest/events";
import { enqueueWorkflow } from "@/server/workflows/workflow-run.service";

const EXPECTED: Record<SystemTestMode, { status: string; minAttempt?: number }> = {
  succeed: { status: "SUCCEEDED" },
  "fail-once": { status: "SUCCEEDED", minAttempt: 2 },
  "fail-always": { status: "FAILED" },
  "non-retriable": { status: "FAILED" },
};
const TIMEOUT_MS = Number(process.env.VERIFY_TIMEOUT_MS ?? 180_000);

async function main() {
  if (process.env.NODE_ENV === "production" || !process.env.INNGEST_DEV) {
    throw new Error("Run this only in development, with INNGEST_DEV set.");
  }
  const db = getDb();
  const org = await db.organization.create({
    data: { name: "Workflow verification", slug: `workflow-verify-${randomUUID().slice(0, 8)}` },
  });
  console.log(`Created temporary organization ${org.id}`);

  try {
    const runs: { mode: SystemTestMode; id: string }[] = [];
    for (const mode of Object.keys(EXPECTED) as SystemTestMode[]) {
      const options = { mode, steps: 3, delaySeconds: 1 };
      const { run } = await enqueueWorkflow(
        { kind: "system", organizationId: org.id },
        { type: "SYSTEM_TEST", input: options, event: (env) => systemTestRequested.create({ ...env, ...options }) },
      );
      runs.push({ mode, id: run.id });
      console.log(`Queued ${mode.padEnd(14)} run ${run.id}`);
    }

    // Idempotency check: re-sending the same run's event must not start a second execution.
    const { inngest } = await import("@/inngest/client");
    const dup = runs[0];
    await inngest.send({
      ...systemTestRequested.create({ workflowRunId: dup.id, organizationId: org.id, mode: "succeed", steps: 3, delaySeconds: 1 }),
      id: `workflow-run-${dup.id}`,
    });
    console.log(`Re-sent the event for ${dup.mode} (should be ignored)`);

    const started = Date.now();
    let rows = await fetchRows(runs.map((r) => r.id));
    while (rows.some((r) => r.status === "QUEUED" || r.status === "RUNNING")) {
      if (Date.now() - started > TIMEOUT_MS) throw new Error("Timed out waiting for runs. Are `npm run dev` and `npm run inngest:dev` running?");
      await new Promise((r) => setTimeout(r, 1000));
      rows = await fetchRows(runs.map((r) => r.id));
    }

    let ok = true;
    console.log("\nmode            status     attempt  progress  duration  error");
    for (const { mode, id } of runs) {
      const row = rows.find((r) => r.id === id)!;
      const want = EXPECTED[mode];
      const pass = row.status === want.status && (!want.minAttempt || row.attempt >= want.minAttempt);
      ok &&= pass;
      const duration = row.startedAt && row.finishedAt ? `${((row.finishedAt.getTime() - row.startedAt.getTime()) / 1000).toFixed(1)}s` : "-";
      console.log(
        `${pass ? "✓" : "✗"} ${mode.padEnd(14)} ${row.status.padEnd(10)} ${String(row.attempt).padEnd(8)} ${String(row.progress).padEnd(9)} ${duration.padEnd(9)} ${row.errorMessage ?? ""}`,
      );
    }
    console.log(ok ? "\nAll scenarios behaved as expected." : "\nSome scenarios did not behave as expected.");
    process.exitCode = ok ? 0 : 1;
  } finally {
    await db.organization.delete({ where: { id: org.id } });
    console.log("Deleted temporary organization");
    await db.$disconnect();
  }
}

function fetchRows(ids: string[]) {
  return getDb().workflowRun.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true, attempt: true, progress: true, errorMessage: true, startedAt: true, finishedAt: true },
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
