import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { createTenant } from "../helpers/factories";

const { createPageVersionForRun } = await import("@/server/pages/page-version.service");

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

async function setup() {
  const tenant = await createTenant();
  const makeRun = () => db.workflowRun.create({ data: { organizationId: tenant.organization.id, type: "CONTENT_GENERATION", input: {} } });
  return { ...tenant, makeRun };
}

const draft = (t: { organization: { id: string }; page: { id: string } }, workflowRunId: string, content = "Draft") => ({
  organizationId: t.organization.id,
  pageId: t.page.id,
  workflowRunId,
  title: "Plumbing in Austin",
  content,
});

describe("createPageVersionForRun", () => {
  it("creates the next version and makes it current", async () => {
    const t = await setup(); // the tenant already has version 1
    const run = await t.makeRun();
    const { version, created } = await createPageVersionForRun(draft(t, run.id));
    expect(created).toBe(true);
    expect(version.versionNumber).toBe(2);
    expect((await db.page.findUniqueOrThrow({ where: { id: t.page.id } })).currentVersionId).toBe(version.id);
  });

  it("returns the existing version when the same run retries", async () => {
    const t = await setup();
    const run = await t.makeRun();
    const first = await createPageVersionForRun(draft(t, run.id, "first attempt"));
    const retry = await createPageVersionForRun(draft(t, run.id, "second attempt"));

    expect(retry).toEqual({ version: first.version, created: false });
    expect(await db.pageVersion.count({ where: { workflowRunId: run.id } })).toBe(1);
  });

  it("creates exactly one version when attempts of the same run race", async () => {
    const t = await setup();
    const run = await t.makeRun();
    const results = await Promise.all(Array.from({ length: 6 }, () => createPageVersionForRun(draft(t, run.id))));

    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(new Set(results.map((r) => r.version.id)).size).toBe(1);
    expect(await db.pageVersion.count({ where: { pageId: t.page.id } })).toBe(2);
  });

  it("gives concurrent runs distinct, consecutive version numbers", async () => {
    const t = await setup();
    const runs = await Promise.all(Array.from({ length: 4 }, () => t.makeRun()));
    await Promise.all(runs.map((r) => createPageVersionForRun(draft(t, r.id))));

    const numbers = (await db.pageVersion.findMany({ where: { pageId: t.page.id }, orderBy: { versionNumber: "asc" } })).map((v) => v.versionNumber);
    expect(numbers).toEqual([1, 2, 3, 4, 5]);
  });

  it("refuses a page from another organization", async () => {
    const a = await setup();
    const b = await createTenant("Other");
    const run = await a.makeRun();
    await expect(createPageVersionForRun({ ...draft(a, run.id), pageId: b.page.id })).rejects.toThrow(/not found/);
    expect(await db.pageVersion.count({ where: { workflowRunId: run.id } })).toBe(0);
  });
});
