import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { clerkMock, createLinkedOrganization, createMember, resetIdentity } from "../helpers/identity";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);

const { createWorkspace, getWorkspace, listWorkspaces } = await import("@/server/workspaces/workspace.service");
const { changeMemberRole, listMembers } = await import("@/server/members/member.service");

const FORBIDDEN = { name: "ForbiddenError", status: 403 };
const NOT_FOUND = { name: "NotFoundError", status: 404 };

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("client workspaces", () => {
  it("lets admins and owners create workspaces, but not editors or viewers", async () => {
    const org = await createLinkedOrganization();
    const owner = await createMember(org, "OWNER");
    const admin = await createMember(org, "ADMIN");
    const editor = await createMember(org, "EDITOR");
    const viewer = await createMember(org, "VIEWER");

    await expect(createWorkspace(owner.ctx, { name: "Owner Client" })).resolves.toMatchObject({ name: "Owner Client" });
    await expect(createWorkspace(admin.ctx, { name: "Admin Client" })).resolves.toMatchObject({ name: "Admin Client" });
    await expect(createWorkspace(editor.ctx, { name: "Nope" })).rejects.toMatchObject(FORBIDDEN);
    await expect(createWorkspace(viewer.ctx, { name: "Nope" })).rejects.toMatchObject(FORBIDDEN);

    expect(await db.clientWorkspace.count()).toBe(2);
  });

  it("lets every role view workspaces", async () => {
    const org = await createLinkedOrganization();
    const admin = await createMember(org, "ADMIN");
    const viewer = await createMember(org, "VIEWER");
    await createWorkspace(admin.ctx, { name: "Visible Client" });

    await expect(listWorkspaces(viewer.ctx)).resolves.toHaveLength(1);
  });

  it("only lists the current organization's workspaces", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const adminA = await createMember(orgA, "ADMIN");
    const adminB = await createMember(orgB, "ADMIN");
    await createWorkspace(adminA.ctx, { name: "A's Client" });
    await createWorkspace(adminB.ctx, { name: "B's Client" });

    const visibleToA = await listWorkspaces(adminA.ctx);
    expect(visibleToA.map((w) => w.name)).toEqual(["A's Client"]);
  });

  it("returns not-found for another organization's workspace instead of revealing it", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const ownerA = await createMember(orgA, "OWNER");
    const adminB = await createMember(orgB, "ADMIN");
    const workspaceOfB = await createWorkspace(adminB.ctx, { name: "Secret Client" });

    await expect(getWorkspace(ownerA.ctx, workspaceOfB.id)).rejects.toMatchObject(NOT_FOUND);
    await expect(getWorkspace(ownerA.ctx, "not-a-uuid")).rejects.toMatchObject(NOT_FOUND);
    await expect(getWorkspace(adminB.ctx, workspaceOfB.id)).resolves.toMatchObject({ id: workspaceOfB.id });
  });

  it("ignores an organizationId smuggled into the input", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const adminA = await createMember(orgA, "ADMIN");

    const created = await createWorkspace(adminA.ctx, { name: "Sneaky", organizationId: orgB.id });

    expect(created.organizationId).toBe(orgA.id);
    expect(await db.clientWorkspace.count({ where: { organizationId: orgB.id } })).toBe(0);
  });

  it("records an audit event for the actor", async () => {
    const org = await createLinkedOrganization();
    const admin = await createMember(org, "ADMIN");
    const workspace = await createWorkspace(admin.ctx, { name: "Audited" });

    const event = await db.auditEvent.findFirstOrThrow({ where: { entityId: workspace.id } });
    expect(event).toMatchObject({ action: "workspace.created", actorUserId: admin.user.id, organizationId: org.id });
  });

  it("rejects invalid input", async () => {
    const org = await createLinkedOrganization();
    const admin = await createMember(org, "ADMIN");
    await expect(createWorkspace(admin.ctx, { name: " " })).rejects.toMatchObject({ name: "ZodError" });
  });
});

describe("member roles", () => {
  it("only owners can change roles", async () => {
    const org = await createLinkedOrganization();
    await createMember(org, "OWNER");
    const admin = await createMember(org, "ADMIN");
    const editor = await createMember(org, "EDITOR");

    for (const actor of [admin, editor]) {
      await expect(
        changeMemberRole(actor.ctx, { membershipId: editor.membership.id, role: "ADMIN" }),
      ).rejects.toMatchObject(FORBIDDEN);
    }
    // Admins can't promote themselves either.
    await expect(
      changeMemberRole(admin.ctx, { membershipId: admin.membership.id, role: "OWNER" }),
    ).rejects.toMatchObject(FORBIDDEN);
  });

  it("lets an owner change a member's role and logs it", async () => {
    const org = await createLinkedOrganization();
    const owner = await createMember(org, "OWNER");
    const viewer = await createMember(org, "VIEWER");

    const updated = await changeMemberRole(owner.ctx, { membershipId: viewer.membership.id, role: "EDITOR" });

    expect(updated.role).toBe("EDITOR");
    expect(clerkMock.setProviderMembershipAdmin).not.toHaveBeenCalled();
    expect(await db.auditEvent.count({ where: { action: "member.role_changed" } })).toBe(1);
  });

  it("syncs ownership changes to the auth provider", async () => {
    const org = await createLinkedOrganization();
    const owner = await createMember(org, "OWNER");
    const admin = await createMember(org, "ADMIN");

    await changeMemberRole(owner.ctx, { membershipId: admin.membership.id, role: "OWNER" });
    expect(clerkMock.setProviderMembershipAdmin).toHaveBeenCalledWith(org.externalId, admin.externalUserId, true);
  });

  it("never leaves an organization without an owner", async () => {
    const org = await createLinkedOrganization();
    const owner = await createMember(org, "OWNER");

    await expect(
      changeMemberRole(owner.ctx, { membershipId: owner.membership.id, role: "ADMIN" }),
    ).rejects.toMatchObject({ name: "ConflictError", status: 409 });
    expect((await db.membership.findUniqueOrThrow({ where: { id: owner.membership.id } })).role).toBe("OWNER");
  });

  it("cannot change a membership in another organization", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const ownerA = await createMember(orgA, "OWNER");
    const viewerB = await createMember(orgB, "VIEWER");

    await expect(
      changeMemberRole(ownerA.ctx, { membershipId: viewerB.membership.id, role: "OWNER" }),
    ).rejects.toMatchObject(NOT_FOUND);
    expect((await db.membership.findUniqueOrThrow({ where: { id: viewerB.membership.id } })).role).toBe("VIEWER");
  });

  it("lists only the current organization's members", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const ownerA = await createMember(orgA, "OWNER");
    await createMember(orgA, "VIEWER");
    await createMember(orgB, "OWNER");

    expect(await listMembers(ownerA.ctx)).toHaveLength(2);
  });
});
