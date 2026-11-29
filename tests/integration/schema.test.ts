import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import {
  createOrganization,
  createPage,
  createPageVersion,
  createTenant,
  createUser,
  createWebsite,
  createWorkspace,
} from "../helpers/factories";

// Prisma error codes
const UNIQUE_VIOLATION = { code: "P2002" };
const FOREIGN_KEY_VIOLATION = { code: "P2003" };

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("tenant hierarchy", () => {
  it("creates an organisation with members, clients, websites and content", async () => {
    const user = await createUser();
    const { organization, workspace, website, page, version } = await createTenant();

    await db.membership.create({
      data: { organizationId: organization.id, userId: user.id, role: "OWNER" },
    });
    await db.page.update({ where: { id: page.id }, data: { currentVersionId: version.id } });

    const loaded = await db.organization.findUniqueOrThrow({
      where: { id: organization.id },
      include: {
        memberships: true,
        clientWorkspaces: { include: { websites: { include: { pages: { include: { currentVersion: true } } } } } },
      },
    });

    expect(loaded.memberships).toHaveLength(1);
    expect(loaded.clientWorkspaces[0].id).toBe(workspace.id);
    expect(loaded.clientWorkspaces[0].websites[0].id).toBe(website.id);
    expect(loaded.clientWorkspaces[0].websites[0].pages[0].currentVersion?.id).toBe(version.id);
  });

  it("generates time-ordered UUIDv7 primary keys", async () => {
    const first = await createOrganization();
    const second = await createOrganization();
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
    expect(first.id < second.id).toBe(true);
  });

  it("supports multiple websites per client workspace", async () => {
    const org = await createOrganization();
    const workspace = await createWorkspace(org.id);
    await createWebsite(org.id, workspace.id, "one.example.com");
    await createWebsite(org.id, workspace.id, "two.example.com");
    await createWebsite(org.id, workspace.id, "three.example.com");

    const count = await db.website.count({ where: { clientWorkspaceId: workspace.id } });
    expect(count).toBe(3);
  });
});

describe("tenant isolation (enforced by composite foreign keys)", () => {
  it("rejects a website that points at another organisation's workspace", async () => {
    const a = await createTenant("Agency A");
    const b = await createOrganization("Agency B");

    await expect(createWebsite(b.id, a.workspace.id)).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
  });

  it("rejects a page on another organisation's website", async () => {
    const a = await createTenant("Agency A");
    const b = await createOrganization("Agency B");

    await expect(createPage(b.id, a.website.id)).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
  });

  it("rejects a page version attached to another organisation's page", async () => {
    const a = await createTenant("Agency A");
    const b = await createOrganization("Agency B");

    await expect(createPageVersion(b.id, a.page.id, 2)).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
  });

  it("rejects keywords, credentials and snapshots for another organisation's website", async () => {
    const a = await createTenant("Agency A");
    const b = await createOrganization("Agency B");

    await expect(
      db.keyword.create({
        data: { organizationId: b.id, websiteId: a.website.id, term: "seo", normalizedTerm: "seo" },
      }),
    ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);

    await expect(
      db.integrationCredential.create({
        data: {
          organizationId: b.id,
          websiteId: a.website.id,
          provider: "WORDPRESS",
          encryptedSecret: "ciphertext",
        },
      }),
    ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);

    await expect(
      db.performanceSnapshot.create({
        data: { organizationId: b.id, websiteId: a.website.id, date: new Date("2026-11-01") },
      }),
    ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
  });

  it("rejects publishing another organisation's page version", async () => {
    const a = await createTenant("Agency A");
    const b = await createTenant("Agency B");

    await expect(
      db.publishRecord.create({
        data: {
          organizationId: b.organization.id,
          websiteId: b.website.id,
          pageId: b.page.id,
          pageVersionId: a.version.id,
          action: "PUBLISH",
        },
      }),
    ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
  });

  it("deleting one organisation leaves other organisations untouched", async () => {
    const a = await createTenant("Agency A");
    const b = await createTenant("Agency B");
    await db.publishRecord.create({
      data: {
        organizationId: a.organization.id,
        websiteId: a.website.id,
        pageId: a.page.id,
        pageVersionId: a.version.id,
        action: "PUBLISH",
        status: "SUCCEEDED",
      },
    });

    await db.organization.delete({ where: { id: a.organization.id } });

    const countsFor = (organizationId: string) =>
      Promise.all([
        db.clientWorkspace.count({ where: { organizationId } }),
        db.website.count({ where: { organizationId } }),
        db.page.count({ where: { organizationId } }),
        db.pageVersion.count({ where: { organizationId } }),
      ]);

    expect(await countsFor(a.organization.id)).toEqual([0, 0, 0, 0]);
    expect(await countsFor(b.organization.id)).toEqual([1, 1, 1, 1]);
    expect(await db.publishRecord.count()).toBe(0);
  });
});

describe("unique constraints", () => {
  it("allows the same workspace slug in different organisations but not twice in one", async () => {
    const a = await createOrganization();
    const b = await createOrganization();
    await createWorkspace(a.id, "acme");
    await createWorkspace(b.id, "acme");

    await expect(createWorkspace(a.id, "acme")).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it("prevents duplicate memberships", async () => {
    const user = await createUser();
    const org = await createOrganization();
    await db.membership.create({ data: { organizationId: org.id, userId: user.id } });

    await expect(
      db.membership.create({ data: { organizationId: org.id, userId: user.id } }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it("prevents the same domain being added twice in one organisation", async () => {
    const org = await createOrganization();
    const workspace = await createWorkspace(org.id);
    const otherWorkspace = await createWorkspace(org.id);
    await createWebsite(org.id, workspace.id, "dupe.example.com");

    await expect(
      createWebsite(org.id, otherWorkspace.id, "dupe.example.com"),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it("tracks a keyword once per website and market", async () => {
    const { organization, website } = await createTenant();
    const base = { organizationId: organization.id, websiteId: website.id, term: "SEO Tools", normalizedTerm: "seo tools" };

    await db.keyword.create({ data: base });
    await db.keyword.create({ data: { ...base, country: "gb" } });

    await expect(db.keyword.create({ data: base })).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it("allows one credential per provider per website", async () => {
    const { organization, website } = await createTenant();
    const data = {
      organizationId: organization.id,
      websiteId: website.id,
      provider: "WORDPRESS" as const,
      encryptedSecret: "ciphertext",
    };
    await db.integrationCredential.create({ data });

    await expect(db.integrationCredential.create({ data })).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it("ignores a duplicate usage entry with the same idempotency key", async () => {
    const org = await createOrganization();
    const entry = {
      organizationId: org.id,
      meter: "AI_OUTPUT_TOKENS" as const,
      quantity: 1200,
      idempotencyKey: `run-1:step-draft:${org.id}`,
    };
    await db.usageLedger.create({ data: entry });

    await expect(db.usageLedger.create({ data: entry })).rejects.toMatchObject(UNIQUE_VIOLATION);
    const total = await db.usageLedger.aggregate({
      where: { organizationId: org.id, meter: "AI_OUTPUT_TOKENS" },
      _sum: { quantity: true },
    });
    expect(total._sum.quantity).toBe(1200);
  });

  it("makes re-syncing a day of performance data idempotent", async () => {
    const { organization, website } = await createTenant();
    const key = { websiteId: website.id, source: "SEARCH_CONSOLE" as const, date: new Date("2026-11-01"), pageUrl: "", query: "" };

    for (const clicks of [10, 12]) {
      await db.performanceSnapshot.upsert({
        where: { websiteId_source_date_pageUrl_query: key },
        create: { ...key, organizationId: organization.id, clicks, impressions: 100 },
        update: { clicks },
      });
    }

    const rows = await db.performanceSnapshot.findMany({ where: { websiteId: website.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].clicks).toBe(12);
  });
});

describe("page versions and publishing history", () => {
  it("keeps every version and rejects a duplicate version number", async () => {
    const { organization, page } = await createTenant();
    await createPageVersion(organization.id, page.id, 2);
    await createPageVersion(organization.id, page.id, 3);

    await expect(createPageVersion(organization.id, page.id, 3)).rejects.toMatchObject(UNIQUE_VIOLATION);

    const versions = await db.pageVersion.findMany({
      where: { pageId: page.id },
      orderBy: { versionNumber: "asc" },
      select: { versionNumber: true },
    });
    expect(versions.map((v) => v.versionNumber)).toEqual([1, 2, 3]);
  });

  it("records publishing history, newest first", async () => {
    const { organization, website, page, version } = await createTenant();
    const v2 = await createPageVersion(organization.id, page.id, 2);
    const base = { organizationId: organization.id, websiteId: website.id, pageId: page.id };

    await db.publishRecord.create({ data: { ...base, pageVersionId: version.id, action: "PUBLISH", status: "SUCCEEDED", externalId: "101" } });
    await db.publishRecord.create({ data: { ...base, pageVersionId: v2.id, action: "UPDATE", status: "FAILED", errorMessage: "401 Unauthorized" } });
    await db.publishRecord.create({ data: { ...base, pageVersionId: v2.id, action: "UPDATE", status: "SUCCEEDED", externalId: "101" } });

    const history = await db.publishRecord.findMany({
      where: { pageId: page.id },
      orderBy: { createdAt: "desc" },
      include: { pageVersion: { select: { versionNumber: true } } },
    });

    expect(history.map((h) => [h.action, h.status, h.pageVersion.versionNumber])).toEqual([
      ["UPDATE", "SUCCEEDED", 2],
      ["UPDATE", "FAILED", 2],
      ["PUBLISH", "SUCCEEDED", 1],
    ]);
  });

  it("blocks deleting a version that has publish history, but allows deleting the page", async () => {
    const { organization, website, page, version } = await createTenant();
    await db.publishRecord.create({
      data: { organizationId: organization.id, websiteId: website.id, pageId: page.id, pageVersionId: version.id, action: "PUBLISH" },
    });

    await expect(db.pageVersion.delete({ where: { id: version.id } })).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);

    await db.page.delete({ where: { id: page.id } });
    expect(await db.pageVersion.count()).toBe(0);
    expect(await db.publishRecord.count()).toBe(0);
  });

  it("clears optional links instead of deleting the page when a keyword or template is removed", async () => {
    const { organization, website, page } = await createTenant();
    const keyword = await db.keyword.create({
      data: { organizationId: organization.id, websiteId: website.id, term: "growth", normalizedTerm: "growth" },
    });
    const template = await db.pageTemplate.create({
      data: { organizationId: organization.id, name: "Blog post", slug: "blog-post" },
    });
    await db.page.update({ where: { id: page.id }, data: { keywordId: keyword.id, templateId: template.id } });

    await db.keyword.delete({ where: { id: keyword.id } });
    await db.pageTemplate.delete({ where: { id: template.id } });

    const reloaded = await db.page.findUniqueOrThrow({ where: { id: page.id } });
    expect(reloaded.keywordId).toBeNull();
    expect(reloaded.templateId).toBeNull();
  });
});

describe("workflow runs", () => {
  it("tracks status transitions and finds active runs for an organisation", async () => {
    const { organization, website, page } = await createTenant();

    const run = await db.workflowRun.create({
      data: { organizationId: organization.id, websiteId: website.id, pageId: page.id, type: "CONTENT_GENERATION" },
    });
    expect(run.status).toBe("QUEUED");

    await db.workflowRun.update({
      where: { id: run.id },
      data: { status: "RUNNING", startedAt: new Date(), currentStep: "draft", progress: 40 },
    });
    await db.workflowRun.create({
      data: { organizationId: organization.id, type: "PERFORMANCE_SYNC", status: "SUCCEEDED", finishedAt: new Date() },
    });

    const active = await db.workflowRun.findMany({
      where: { organizationId: organization.id, status: { in: ["QUEUED", "RUNNING"] } },
      orderBy: { createdAt: "desc" },
    });
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ status: "RUNNING", currentStep: "draft", progress: 40 });
  });

  it("rejects a second run with the same idempotency key in one organisation", async () => {
    const a = await createOrganization();
    const b = await createOrganization();
    const run = { type: "KEYWORD_RESEARCH" as const, idempotencyKey: "kw-research:2026-11-29" };

    await db.workflowRun.create({ data: { ...run, organizationId: a.id } });
    await db.workflowRun.create({ data: { ...run, organizationId: b.id } });

    await expect(
      db.workflowRun.create({ data: { ...run, organizationId: a.id } }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it("keeps generated versions when their workflow run is deleted", async () => {
    const { organization, page } = await createTenant();
    const run = await db.workflowRun.create({
      data: { organizationId: organization.id, type: "CONTENT_GENERATION" },
    });
    const version = await db.pageVersion.create({
      data: {
        organizationId: organization.id,
        pageId: page.id,
        versionNumber: 2,
        title: "AI draft",
        content: "...",
        source: "AI_GENERATED",
        workflowRunId: run.id,
      },
    });

    await db.workflowRun.delete({ where: { id: run.id } });
    const reloaded = await db.pageVersion.findUniqueOrThrow({ where: { id: version.id } });
    expect(reloaded.workflowRunId).toBeNull();
  });
});
