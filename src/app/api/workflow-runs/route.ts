import { jsonOk } from "@/lib/api";
import { withAuth } from "@/server/auth/guards";
import { listWorkflowRuns } from "@/server/workflows/workflow-run.service";

/** GET /api/workflow-runs?status=&type=&limit=: recent runs in the active organisation. */
export const GET = withAuth("content:view", async (request, { auth }) => {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return jsonOk({ data: await listWorkflowRuns(auth, params) }, { headers: { "Cache-Control": "no-store" } });
});
