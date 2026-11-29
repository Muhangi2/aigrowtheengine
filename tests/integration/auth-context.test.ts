import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import {
  clerkMock,
  createLinkedOrganization,
  createMember,
  identity,
  resetIdentity,
  signInAs,
  signOut,
} from "../helpers/identity";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);

const { getAuthContext } = await import("@/server/auth/context");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("getAuthContext", () => {
  it("rejects requests with no session", async () => {
    signOut();
    await expect(getAuthContext()).rejects.toMatchObject({ name: "UnauthorizedError", status: 401 });
  });

  it("rejects a signed-in user with no active organization", async () => {
    signInAs("user_lonely", null);
    await expect(getAuthContext()).rejects.toMatchObject({ name: "NoActiveOrganizationError", status: 403 });
  });

  it("resolves the membership for the session's active organization", async () => {
    const org = await createLinkedOrganization();
    const editor = await createMember(org, "EDITOR");
    signInAs(editor.externalUserId, org.externalId);

    await expect(getAuthContext()).resolves.toEqual(editor.ctx);
    // Already mirrored locally, so the provider isn't called.
    expect(clerkMock.fetchProviderMembershipRole).not.toHaveBeenCalled();
  });

  it("denies access to an organization the user doesn't belong to (cross-tenant)", async () => {
    const orgA = await createLinkedOrganization("A");
    const orgB = await createLinkedOrganization("B");
    const memberOfA = await createMember(orgA, "OWNER");

    // The session claims org B, but the user only belongs to A, and Clerk agrees.
    signInAs(memberOfA.externalUserId, orgB.externalId);

    await expect(getAuthContext()).rejects.toMatchObject({ name: "ForbiddenError", status: 403 });
    expect(await db.membership.count({ where: { organizationId: orgB.id } })).toBe(0);
  });

  it("does not grant access to an unknown organization, and creates nothing", async () => {
    signInAs("user_x", "org_does_not_exist");
    await expect(getAuthContext()).rejects.toMatchObject({ name: "ForbiddenError" });
    expect(await db.organization.count()).toBe(0);
    expect(await db.user.count()).toBe(0);
  });

  it("provisions user, organization and membership on first visit when the provider confirms it", async () => {
    identity.users.set("user_new", { externalId: "user_new", email: "new@example.com", name: "New", imageUrl: null });
    identity.orgs.set("org_new", { externalId: "org_new", name: "New Agency", slug: "new-agency" });
    identity.memberships.set("org_new:user_new", "member");
    signInAs("user_new", "org_new");

    const ctx = await getAuthContext();

    // Non-admin provider members start with the least-privileged role.
    expect(ctx.role).toBe("VIEWER");
    const membership = await db.membership.findUniqueOrThrow({
      where: { id: ctx.membershipId },
      include: { user: true, organization: true },
    });
    expect(membership.user.externalId).toBe("user_new");
    expect(membership.organization.externalId).toBe("org_new");
  });

  it("maps a provider admin to OWNER when provisioning", async () => {
    identity.users.set("user_founder", { externalId: "user_founder", email: null, name: null, imageUrl: null });
    identity.orgs.set("org_f", { externalId: "org_f", name: "Founders", slug: null });
    identity.memberships.set("org_f:user_founder", "admin");
    signInAs("user_founder", "org_f");

    const ctx = await getAuthContext();
    expect(ctx.role).toBe("OWNER");
    expect((await db.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } })).slug).toBe("founders");
  });

  it("uses the role stored in our database, not anything from the provider token", async () => {
    const org = await createLinkedOrganization();
    const viewer = await createMember(org, "VIEWER");
    identity.memberships.set(`${org.externalId}:${viewer.externalUserId}`, "admin");
    signInAs(viewer.externalUserId, org.externalId);

    expect((await getAuthContext()).role).toBe("VIEWER");
  });
});
