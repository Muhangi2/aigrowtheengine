import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import {
  createLinkedOrganization,
  createMember,
  resetIdentity,
  signInAs,
  signOut,
} from "../helpers/identity";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
// revalidatePath needs a Next.js request scope; it's irrelevant to these tests.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const workspacesRoute = await import("@/app/api/workspaces/route");
const meRoute = await import("@/app/api/me/route");
const { createWorkspaceAction } = await import("@/app/(app)/dashboard/clients/actions");
const { changeMemberRoleAction } = await import("@/app/(app)/dashboard/settings/actions");
const { requirePageAuth } = await import("@/server/auth/guards");

const noParams = { params: Promise.resolve({}) };

function jsonRequest(method: string, body?: unknown) {
  return new Request("http://localhost/api/workspaces", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("route handlers", () => {
  it("return 401 JSON when signed out", async () => {
    signOut();
    for (const response of [
      await workspacesRoute.GET(jsonRequest("GET"), noParams),
      await workspacesRoute.POST(jsonRequest("POST", { name: "X" }), noParams),
      await meRoute.GET(jsonRequest("GET"), noParams),
    ]) {
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: { code: "UNAUTHORIZED", message: "You must be signed in" } });
    }
    expect(await db.clientWorkspace.count()).toBe(0);
  });

  it("return 403 when signed in without an active organization", async () => {
    signInAs("user_no_org", null);
    const response = await workspacesRoute.GET(jsonRequest("GET"), noParams);
    expect(response.status).toBe(403);
  });

  it("return 403 when the role lacks the permission", async () => {
    const org = await createLinkedOrganization();
    const viewer = await createMember(org, "VIEWER");
    signInAs(viewer.externalUserId, org.externalId);

    const response = await workspacesRoute.POST(jsonRequest("POST", { name: "Blocked" }), noParams);
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
    expect(await db.clientWorkspace.count()).toBe(0);
  });

  it("create in the session's organization even if the body names another one", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const admin = await createMember(orgA, "ADMIN");
    signInAs(admin.externalUserId, orgA.externalId);

    const response = await workspacesRoute.POST(
      jsonRequest("POST", { name: "Client", organizationId: orgB.id }),
      noParams,
    );

    expect(response.status).toBe(201);
    expect((await response.json()).data.organizationId).toBe(orgA.id);
    expect(await db.clientWorkspace.count({ where: { organizationId: orgB.id } })).toBe(0);
  });

  it("return 422 for an invalid body", async () => {
    const org = await createLinkedOrganization();
    const admin = await createMember(org, "ADMIN");
    signInAs(admin.externalUserId, org.externalId);

    const response = await workspacesRoute.POST(jsonRequest("POST", { name: "" }), noParams);
    expect(response.status).toBe(422);
  });

  it("GET /api/me returns the caller's role and permissions", async () => {
    const org = await createLinkedOrganization();
    const editor = await createMember(org, "EDITOR");
    signInAs(editor.externalUserId, org.externalId);

    const body = await (await meRoute.GET(jsonRequest("GET"), noParams)).json();
    expect(body.role).toBe("EDITOR");
    expect(body.organization.id).toBe(org.id);
    expect(body.permissions).toContain("content:submit");
    expect(body.permissions).not.toContain("content:publish");
  });
});

describe("server actions", () => {
  it("refuse to run when signed out", async () => {
    signOut();
    const result = await createWorkspaceAction({ name: "X" });
    expect(result).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(await db.clientWorkspace.count()).toBe(0);
  });

  it("refuse when the role lacks the permission", async () => {
    const org = await createLinkedOrganization();
    const editor = await createMember(org, "EDITOR");
    signInAs(editor.externalUserId, org.externalId);

    const result = await createWorkspaceAction({ name: "X" });
    expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("ignore an organizationId field posted with the form", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const admin = await createMember(orgA, "ADMIN");
    signInAs(admin.externalUserId, orgA.externalId);

    const result = await createWorkspaceAction({ name: "Mine", organizationId: orgB.id });

    expect(result?.ok).toBe(true);
    expect(await db.clientWorkspace.count({ where: { organizationId: orgA.id } })).toBe(1);
    expect(await db.clientWorkspace.count({ where: { organizationId: orgB.id } })).toBe(0);
  });

  it("can't change roles in another organization by posting its membership ID", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const ownerA = await createMember(orgA, "OWNER");
    const viewerB = await createMember(orgB, "VIEWER");
    signInAs(ownerA.externalUserId, orgA.externalId);

    const result = await changeMemberRoleAction(null, form({ membershipId: viewerB.membership.id, role: "OWNER" }));

    expect(result).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect((await db.membership.findUniqueOrThrow({ where: { id: viewerB.membership.id } })).role).toBe("VIEWER");
  });
});

describe("page guard", () => {
  async function redirectTarget(promise: Promise<unknown>) {
    const error = await promise.then(() => null, (e: unknown) => e);
    // Next.js redirects throw an error whose digest is "NEXT_REDIRECT;<type>;<url>;…".
    return (error as { digest?: string } | null)?.digest?.split(";")[2];
  }

  it("sends signed-out visitors to sign in", async () => {
    signOut();
    expect(await redirectTarget(requirePageAuth())).toBe("/sign-in");
  });

  it("sends users without an organization to onboarding", async () => {
    signInAs("user_x", null);
    expect(await redirectTarget(requirePageAuth())).toBe("/onboarding");
  });

  it("sends users whose active organization isn't theirs to onboarding", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const memberA = await createMember(orgA, "OWNER");
    signInAs(memberA.externalUserId, orgB.externalId);
    expect(await redirectTarget(requirePageAuth())).toBe("/onboarding");
  });
});
