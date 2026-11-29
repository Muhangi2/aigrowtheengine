import { jsonOk } from "@/lib/api";
import { ValidationError } from "@/lib/errors";
import { withAuth } from "@/server/auth/guards";
import { createWorkspace, listWorkspaces } from "@/server/workspaces/workspace.service";

/** GET /api/workspaces: client workspaces in the active organisation. */
export const GET = withAuth("content:view", async (_request, { auth }) => {
  return jsonOk({ data: await listWorkspaces(auth) });
});

/** POST /api/workspaces { name }: creates a client workspace. Admins and owners only. */
export const POST = withAuth("workspaces:manage", async (request, { auth }) => {
  const body = await request.json().catch(() => {
    throw new ValidationError("Request body must be JSON");
  });
  return jsonOk({ data: await createWorkspace(auth, body) }, { status: 201 });
});
