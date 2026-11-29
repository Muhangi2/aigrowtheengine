import type { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";

const verifyWebhook = vi.fn();
vi.mock("@clerk/nextjs/webhooks", () => ({ verifyWebhook }));

const { POST } = await import("@/app/api/webhooks/clerk/route");

const request = () => new Request("http://localhost/api/webhooks/clerk", { method: "POST" }) as unknown as NextRequest;

function membershipEvent(type: string, role: "org:admin" | "org:member", userId = "user_1") {
  return {
    type,
    data: {
      role,
      organization: { id: "org_1", name: "Acme", slug: "acme" },
      public_user_data: { user_id: userId, first_name: "Ada", last_name: "L", image_url: "" },
    },
  };
}

async function deliver(event: unknown) {
  verifyWebhook.mockResolvedValueOnce(event);
  return POST(request());
}

beforeEach(async () => {
  await resetDatabase();
  verifyWebhook.mockReset();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Clerk webhook", () => {
  it("rejects requests that fail signature verification and changes nothing", async () => {
    verifyWebhook.mockRejectedValueOnce(new Error("bad signature"));
    const response = await POST(request());
    expect(response.status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });

  it("creates members as Viewers and Clerk admins as Owners", async () => {
    await deliver(membershipEvent("organizationMembership.created", "org:member", "user_m"));
    await deliver(membershipEvent("organizationMembership.created", "org:admin", "user_a"));

    const roles = await db.membership.findMany({ select: { role: true, user: { select: { externalId: true } } } });
    expect(Object.fromEntries(roles.map((r) => [r.user.externalId, r.role]))).toEqual({
      user_m: "VIEWER",
      user_a: "OWNER",
    });
  });

  it("keeps in-app roles when Clerk sends an unrelated membership update", async () => {
    await deliver(membershipEvent("organizationMembership.created", "org:member"));
    await db.membership.updateMany({ data: { role: "EDITOR" } });

    await deliver(membershipEvent("organizationMembership.updated", "org:member"));
    expect((await db.membership.findFirstOrThrow()).role).toBe("EDITOR");

    await deliver(membershipEvent("organizationMembership.updated", "org:admin"));
    expect((await db.membership.findFirstOrThrow()).role).toBe("OWNER");
  });

  it("doesn't overwrite a user's email with partial membership data", async () => {
    await deliver({
      type: "user.created",
      data: {
        id: "user_1",
        email_addresses: [{ id: "e1", email_address: "Ada@Example.com" }],
        primary_email_address_id: "e1",
        first_name: "Ada",
        last_name: "Lovelace",
        image_url: "",
      },
    });
    await deliver(membershipEvent("organizationMembership.created", "org:member"));

    expect((await db.user.findUniqueOrThrow({ where: { externalId: "user_1" } })).email).toBe("ada@example.com");
  });

  it("removes access when a membership is deleted", async () => {
    await deliver(membershipEvent("organizationMembership.created", "org:member"));
    await deliver(membershipEvent("organizationMembership.deleted", "org:member"));
    expect(await db.membership.count()).toBe(0);
  });

  it("unlinks, rather than deletes, an organization deleted in Clerk", async () => {
    await deliver(membershipEvent("organizationMembership.created", "org:admin"));
    const org = await db.organization.findFirstOrThrow();
    await db.clientWorkspace.create({ data: { organizationId: org.id, name: "Client", slug: "client" } });

    await deliver({ type: "organization.deleted", data: { id: "org_1", deleted: true } });

    const after = await db.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(after.externalId).toBeNull();
    expect(await db.membership.count()).toBe(0);
    expect(await db.clientWorkspace.count()).toBe(1);
  });

  it("acknowledges event types it doesn't handle", async () => {
    const response = await deliver({ type: "session.created", data: {} });
    expect(response.status).toBe(200);
  });
});
