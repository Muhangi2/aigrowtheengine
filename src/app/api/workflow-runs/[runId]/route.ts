import { jsonOk } from "@/lib/api";
import { withAuth } from "@/server/auth/guards";
import { getWorkflowRun } from "@/server/workflows/workflow-run.service";

/** GET /api/workflow-runs/:runId: one run's status, for polling from the browser. */
export const GET = withAuth<{ runId: string }>("content:view", async (_request, { auth, params }) => {
  return jsonOk({ data: await getWorkflowRun(auth, params.runId) }, { headers: { "Cache-Control": "no-store" } });
});
