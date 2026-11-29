import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { subscribe } from "../helpers/billing";
import { createLinkedOrganization, createMember, resetIdentity, signInAs, signOut } from "../helpers/identity";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { createWorkspace, updateWorkspace, getWorkspace } = await import("@/server/workspaces/workspace.service");
const { createWebsite, getWebsite, listWebsites, updateWebsite } = await import("@/server/websites/website.service");
const { getDashboardOverview } = await import("@/server/dashboard/dashboard.service");
const { createWebsiteAction, updateWebsiteAction } = await import("@/app/(app)/dashboard/websites/actions");
const { updateWorkspaceAction } = await import("@/app/(app)/dashboard/clients/actions");

const FORBIDDEN = { name: "ForbiddenError", status: 403 };
const NOT_FOUND = { name: "NotFoundError", status: 404 };

const siteInput = (overrides: Record<string, unknown> = {}) => ({
  name: "Northwind Dental",
  url: "https://www.northwind.com/",
  platform: "WORDPRESS",
  language: "en",
  country: "us",
  industry: "Dental clinic",
  businessDescription: "Family dentistry since 2004.",
  targetAudience: "Families downtown",
  services: ["Cleanings", "Implants"],
  targetLocations: ["Austin, TX"],
  brandVoice: "Warm and plain-spoken",
  ...overrides,
});

/** An org with an admin, a viewer and one client workspace. */
async function setup(name = "Agency") {
  const org = await createLinkedOrganization(name);
  await subscribe(org.id); // no plan limits here (see billing tests)
  const owner = await createMember(org, "OWNER");
  const admin = await createMember(org, "ADMIN");
  const editor = await createMember(org, "EDITOR");
  const viewer = await createMember(org, "VIEWER");
  const workspace = await createWorkspace(admin.ctx, { name: `${name} Client` });
  return { org, owner, admin, editor, viewer, workspace };
}

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("creating websites", () => {
  it("stores the normalised domain and full brand profile", async () => {
    const { admin, workspace, org } = await setup();
    const website = await createWebsite(admin.ctx, workspace.id, siteInput());

    expect(website).toMatchObject({
      organizationId: org.id,
      clientWorkspaceId: workspace.id,
      baseUrl: "https://www.northwind.com",
      domain: "northwind.com",
      platform: "WORDPRESS",
      defaultLanguage: "en",
      defaultCountry: "us",
      industry: "Dental clinic",
      services: ["Cleanings", "Implants"],
      targetLocations: ["Austin, TX"],
      brandVoice: "Warm and plain-spoken",
    });
    expect(await db.auditEvent.count({ where: { action: "website.created", entityId: website.id } })).toBe(1);
  });

  it("supports several websites per workspace", async () => {
    const { admin, workspace } = await setup();
    await createWebsite(admin.ctx, workspace.id, siteInput({ url: "one.com" }));
    await createWebsite(admin.ctx, workspace.id, siteInput({ url: "two.com" }));
    expect(await listWebsites(admin.ctx, { workspaceId: workspace.id })).toHaveLength(2);
  });

  it("is limited to admins and owners", async () => {
    const { owner, admin, editor, viewer, workspace } = await setup();
    await expect(createWebsite(owner.ctx, workspace.id, siteInput({ url: "a.com" }))).resolves.toBeTruthy();
    await expect(createWebsite(admin.ctx, workspace.id, siteInput({ url: "b.com" }))).resolves.toBeTruthy();
    await expect(createWebsite(editor.ctx, workspace.id, siteInput({ url: "c.com" }))).rejects.toMatchObject(FORBIDDEN);
    await expect(createWebsite(viewer.ctx, workspace.id, siteInput({ url: "d.com" }))).rejects.toMatchObject(FORBIDDEN);
  });

  it("can't add a website to another organization's workspace", async () => {
    const a = await setup("A");
    const b = await setup("B");
    await expect(createWebsite(a.admin.ctx, b.workspace.id, siteInput())).rejects.toMatchObject(NOT_FOUND);
    expect(await db.website.count()).toBe(0);
  });

  it("rejects a domain already added in the same organization, but allows it in another", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const other = await createWorkspace(a.admin.ctx, { name: "Second Client" });

    await createWebsite(a.admin.ctx, a.workspace.id, siteInput({ url: "northwind.com" }));
    await expect(
      createWebsite(a.admin.ctx, other.id, siteInput({ url: "https://www.northwind.com" })),
    ).rejects.toMatchObject({ name: "ConflictError", status: 409 });
    await expect(createWebsite(b.admin.ctx, b.workspace.id, siteInput({ url: "northwind.com" }))).resolves.toBeTruthy();
  });

  it("rejects invalid input before touching the database", async () => {
    const { admin, workspace } = await setup();
    await expect(createWebsite(admin.ctx, workspace.id, siteInput({ url: "localhost" }))).rejects.toMatchObject({
      name: "ZodError",
    });
    expect(await db.website.count()).toBe(0);
  });
});

describe("viewing websites", () => {
  it("lets every role view, and only shows the current organization's sites", async () => {
    const a = await setup("A");
    const b = await setup("B");
    await createWebsite(a.admin.ctx, a.workspace.id, siteInput({ url: "a-site.com" }));
    await createWebsite(b.admin.ctx, b.workspace.id, siteInput({ url: "b-site.com" }));

    const visible = await listWebsites(a.viewer.ctx);
    expect(visible.map((w) => w.domain)).toEqual(["a-site.com"]);
  });

  it("returns nothing when filtering by another organization's workspace", async () => {
    const a = await setup("A");
    const b = await setup("B");
    await createWebsite(b.admin.ctx, b.workspace.id, siteInput());
    expect(await listWebsites(a.admin.ctx, { workspaceId: b.workspace.id })).toEqual([]);
    expect(await listWebsites(a.admin.ctx, { workspaceId: "garbage" })).toEqual([]);
  });

  it("hides another organization's website behind not-found", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const siteOfB = await createWebsite(b.admin.ctx, b.workspace.id, siteInput());

    await expect(getWebsite(a.owner.ctx, siteOfB.id)).rejects.toMatchObject(NOT_FOUND);
    await expect(getWebsite(a.owner.ctx, "not-a-uuid")).rejects.toMatchObject(NOT_FOUND);
    await expect(getWebsite(b.viewer.ctx, siteOfB.id)).resolves.toMatchObject({ id: siteOfB.id });
  });
});

describe("editing websites", () => {
  it("updates the profile and records which fields changed", async () => {
    const { admin, workspace } = await setup();
    const website = await createWebsite(admin.ctx, workspace.id, siteInput());

    const updated = await updateWebsite(
      admin.ctx,
      website.id,
      siteInput({ brandVoice: "Confident", services: ["Implants"], platform: "WEBFLOW" }),
    );

    expect(updated).toMatchObject({ brandVoice: "Confident", services: ["Implants"], platform: "WEBFLOW" });
    const event = await db.auditEvent.findFirstOrThrow({ where: { action: "website.updated" } });
    expect((event.metadata as { changed: string[] }).changed.sort()).toEqual(["brandVoice", "platform", "services"]);
  });

  it("is limited to admins and owners", async () => {
    const { admin, editor, viewer, workspace } = await setup();
    const website = await createWebsite(admin.ctx, workspace.id, siteInput());
    for (const actor of [editor, viewer]) {
      await expect(updateWebsite(actor.ctx, website.id, siteInput({ name: "Hacked" }))).rejects.toMatchObject(FORBIDDEN);
    }
    expect((await db.website.findUniqueOrThrow({ where: { id: website.id } })).name).toBe("Northwind Dental");
  });

  it("can't edit another organization's website", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const siteOfB = await createWebsite(b.admin.ctx, b.workspace.id, siteInput());

    await expect(updateWebsite(a.owner.ctx, siteOfB.id, siteInput({ name: "Hacked" }))).rejects.toMatchObject(NOT_FOUND);
    expect((await db.website.findUniqueOrThrow({ where: { id: siteOfB.id } })).name).toBe("Northwind Dental");
  });

  it("can't move a website to another organization or workspace", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const website = await createWebsite(a.admin.ctx, a.workspace.id, siteInput());

    await updateWebsite(
      a.admin.ctx,
      website.id,
      siteInput({ organizationId: b.org.id, clientWorkspaceId: b.workspace.id }),
    );

    const after = await db.website.findUniqueOrThrow({ where: { id: website.id } });
    expect(after.organizationId).toBe(a.org.id);
    expect(after.clientWorkspaceId).toBe(a.workspace.id);
  });
});

describe("client workspaces", () => {
  it("updates the name and notes, keeping the slug stable", async () => {
    const { admin, workspace } = await setup();
    const updated = await updateWorkspace(admin.ctx, workspace.id, { name: "Renamed", description: "VIP" });
    expect(updated).toMatchObject({ name: "Renamed", description: "VIP", slug: workspace.slug });
  });

  it("only admins and owners can edit, and only their own organization's", async () => {
    const a = await setup("A");
    const b = await setup("B");
    await expect(updateWorkspace(a.editor.ctx, a.workspace.id, { name: "Nope" })).rejects.toMatchObject(FORBIDDEN);
    await expect(updateWorkspace(a.owner.ctx, b.workspace.id, { name: "Nope" })).rejects.toMatchObject(NOT_FOUND);
  });

  it("includes the website count", async () => {
    const { admin, workspace } = await setup();
    await createWebsite(admin.ctx, workspace.id, siteInput());
    expect((await getWorkspace(admin.ctx, workspace.id))._count.websites).toBe(1);
  });
});

describe("dashboard overview", () => {
  it("counts only the current organization's data", async () => {
    const a = await setup("A");
    const b = await setup("B");
    await createWebsite(a.admin.ctx, a.workspace.id, siteInput({ url: "a1.com" }));
    await createWebsite(a.admin.ctx, a.workspace.id, siteInput({ url: "a2.com" }));
    await createWebsite(b.admin.ctx, b.workspace.id, siteInput({ url: "b1.com" }));

    const overview = await getDashboardOverview(a.viewer.ctx);
    expect(overview.counts).toEqual({ clients: 1, websites: 2, publishedPages: 0, trackedKeywords: 0 });
    expect(overview.recentWebsites.map((w) => w.domain).sort()).toEqual(["a1.com", "a2.com"]);
  });
});

describe("server actions", () => {
  it("return field errors for invalid input", async () => {
    const { admin, workspace, org } = await setup();
    signInAs(admin.externalUserId, org.externalId);

    const result = await createWebsiteAction(workspace.id, siteInput({ name: "", url: "nope" }));

    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    if (!result.ok) expect(Object.keys(result.error.fieldErrors ?? {}).sort()).toEqual(["name", "url"]);
  });

  it("refuse when signed out or under-privileged", async () => {
    const { editor, workspace, org } = await setup();
    signOut();
    expect(await createWebsiteAction(workspace.id, siteInput())).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });

    signInAs(editor.externalUserId, org.externalId);
    expect(await createWebsiteAction(workspace.id, siteInput())).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await db.website.count()).toBe(0);
  });

  it("can't target another organization's records by ID", async () => {
    const a = await setup("A");
    const b = await setup("B");
    const siteOfB = await createWebsite(b.admin.ctx, b.workspace.id, siteInput());
    signInAs(a.owner.externalUserId, a.org.externalId);

    expect(await createWebsiteAction(b.workspace.id, siteInput({ url: "x.com" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(await updateWebsiteAction(siteOfB.id, siteInput({ name: "Hacked" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(await updateWorkspaceAction(b.workspace.id, { name: "Hacked" })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("report a duplicate domain as a form-level message", async () => {
    const { admin, workspace, org } = await setup();
    signInAs(admin.externalUserId, org.externalId);
    await createWebsiteAction(workspace.id, siteInput());

    const result = await createWebsiteAction(workspace.id, siteInput());
    expect(result).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", message: "This domain has already been added to your organization" },
    });
  });
});
