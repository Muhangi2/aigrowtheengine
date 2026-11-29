import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, resetDatabase } from "../helpers/db";
import { resetIdentity, signInAs } from "../helpers/identity";
import { setupSeoTenant } from "../helpers/seo";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { addKeyword, importKeywords, listKeywords, deleteKeywords } = await import("@/server/keywords/keyword.service");
const { createOpportunity } = await import("@/server/opportunities/opportunity.service");
const { importKeywordsAction } = await import("@/app/(app)/dashboard/keywords/actions");

const FORBIDDEN = { name: "ForbiddenError", status: 403 };
const NOT_FOUND = { name: "NotFoundError", status: 404 };

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("adding keywords", () => {
  it("normalises the term and defaults the market to the website's", async () => {
    const { editor, website } = await setupSeoTenant();
    const keyword = await addKeyword(editor.ctx, website.id, { term: "  Emergency   Plumber ", searchVolume: "1200", intent: "" });

    expect(keyword).toMatchObject({
      term: "Emergency Plumber",
      normalizedTerm: "emergency plumber",
      country: "us",
      language: "en",
      searchVolume: 1200,
      intent: null,
      source: "MANUAL",
    });
  });

  it("rejects a keyword already tracked for the website, ignoring case", async () => {
    const { editor, website } = await setupSeoTenant();
    await addKeyword(editor.ctx, website.id, { term: "plumber" });
    await expect(addKeyword(editor.ctx, website.id, { term: "PLUMBER" })).rejects.toMatchObject({
      name: "ConflictError",
    });
  });

  it("lets editors and up add keywords, but not viewers", async () => {
    const { editor, admin, viewer, website } = await setupSeoTenant();
    await expect(addKeyword(editor.ctx, website.id, { term: "a" })).resolves.toBeTruthy();
    await expect(addKeyword(admin.ctx, website.id, { term: "b" })).resolves.toBeTruthy();
    await expect(addKeyword(viewer.ctx, website.id, { term: "c" })).rejects.toMatchObject(FORBIDDEN);
  });

  it("can't add keywords to another organization's website", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    await expect(addKeyword(a.owner.ctx, b.website.id, { term: "x" })).rejects.toMatchObject(NOT_FOUND);
    expect(await db.keyword.count()).toBe(0);
  });
});

describe("importing keywords", () => {
  it("creates new keywords, updates metrics on existing ones and reports a summary", async () => {
    const { editor, website } = await setupSeoTenant();
    await addKeyword(editor.ctx, website.id, { term: "plumber", searchVolume: 100 });

    const summary = await importKeywords(editor.ctx, website.id, {
      rows: [
        { term: "Plumber", searchVolume: 900, difficulty: 30 },
        { term: "drain cleaning", searchVolume: 400 },
        { term: "water heater" },
      ],
    });

    expect(summary).toEqual({ created: 2, updated: 1, unchanged: 0 });
    const plumber = await db.keyword.findFirstOrThrow({ where: { normalizedTerm: "plumber" } });
    expect(plumber).toMatchObject({ searchVolume: 900, difficulty: 30, source: "MANUAL" });
    expect(await db.keyword.count({ where: { source: "IMPORT" } })).toBe(2);
  });

  it("never erases existing metrics with blanks, and can skip updates", async () => {
    const { editor, website } = await setupSeoTenant();
    await addKeyword(editor.ctx, website.id, { term: "plumber", searchVolume: 100, difficulty: 20 });

    const blank = await importKeywords(editor.ctx, website.id, { rows: [{ term: "plumber" }] });
    expect(blank).toEqual({ created: 0, updated: 0, unchanged: 1 });

    const skipped = await importKeywords(editor.ctx, website.id, { rows: [{ term: "plumber", searchVolume: 5 }], updateExisting: false });
    expect(skipped).toEqual({ created: 0, updated: 0, unchanged: 1 });
    expect((await db.keyword.findFirstOrThrow()).searchVolume).toBe(100);
  });

  it("re-scores opportunities whose keywords got new metrics", async () => {
    const { editor, website } = await setupSeoTenant();
    const keyword = await addKeyword(editor.ctx, website.id, { term: "plumber austin" });
    const opportunity = await createOpportunity(editor.ctx, website.id, {
      templateKey: "service-location",
      templateInputs: { service: "Plumber", location: "Austin" },
      intent: "TRANSACTIONAL",
      keywordIds: [keyword.id],
    });
    expect(opportunity.score).toBe(20);

    await importKeywords(editor.ctx, website.id, { rows: [{ term: "plumber austin", searchVolume: 10000, difficulty: 0 }] });
    expect((await db.seoOpportunity.findUniqueOrThrow({ where: { id: opportunity.id } })).score).toBe(100);
  });

  it("is all-or-nothing: an invalid row rejects the whole import", async () => {
    const { editor, website } = await setupSeoTenant();
    await expect(
      importKeywords(editor.ctx, website.id, { rows: [{ term: "ok" }, { term: "bad", difficulty: 500 }] }),
    ).rejects.toMatchObject({ name: "ZodError" });
    expect(await db.keyword.count()).toBe(0);
  });

  it("is refused for viewers and for other organizations' websites", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    signInAs(a.viewer.externalUserId, a.org.externalId);
    expect(await importKeywordsAction(a.website.id, { rows: [{ term: "x" }] })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });

    signInAs(a.owner.externalUserId, a.org.externalId);
    expect(await importKeywordsAction(b.website.id, { rows: [{ term: "x" }] })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await db.keyword.count()).toBe(0);
  });
});

describe("listing and deleting keywords", () => {
  it("filters by search, intent and whether they're in an opportunity", async () => {
    const { editor, website } = await setupSeoTenant();
    const a = await addKeyword(editor.ctx, website.id, { term: "plumber austin", intent: "TRANSACTIONAL" });
    await addKeyword(editor.ctx, website.id, { term: "how to unclog a drain", intent: "INFORMATIONAL" });
    await createOpportunity(editor.ctx, website.id, {
      templateKey: "service-location",
      templateInputs: { service: "Plumber", location: "Austin" },
      intent: "TRANSACTIONAL",
      keywordIds: [a.id],
    });

    expect((await listKeywords(editor.ctx, website.id, { search: "PLUMBER" })).map((k) => k.term)).toEqual(["plumber austin"]);
    expect((await listKeywords(editor.ctx, website.id, { intent: "INFORMATIONAL" })).map((k) => k.term)).toEqual(["how to unclog a drain"]);
    expect((await listKeywords(editor.ctx, website.id, { unassigned: true })).map((k) => k.term)).toEqual(["how to unclog a drain"]);
  });

  it("removes deleted keywords from opportunities and promotes a new primary", async () => {
    const { editor, website } = await setupSeoTenant();
    const primary = await addKeyword(editor.ctx, website.id, { term: "plumber austin", searchVolume: 1000 });
    const second = await addKeyword(editor.ctx, website.id, { term: "austin plumbers", searchVolume: 10 });
    const opportunity = await createOpportunity(editor.ctx, website.id, {
      templateKey: "service-location",
      templateInputs: { service: "Plumber", location: "Austin" },
      intent: "TRANSACTIONAL",
      keywordIds: [primary.id, second.id],
    });

    await deleteKeywords(editor.ctx, website.id, [primary.id]);

    const links = await db.opportunityKeyword.findMany({ where: { opportunityId: opportunity.id } });
    expect(links).toEqual([expect.objectContaining({ keywordId: second.id, isPrimary: true })]);
    const rescored = await db.seoOpportunity.findUniqueOrThrow({ where: { id: opportunity.id } });
    expect(rescored.score).toBeLessThan(opportunity.score);
  });

  it("only deletes keywords from the given website in the current organization", async () => {
    const a = await setupSeoTenant("A");
    const b = await setupSeoTenant("B");
    const keywordOfB = await addKeyword(b.editor.ctx, b.website.id, { term: "x" });

    await expect(deleteKeywords(a.owner.ctx, a.website.id, [keywordOfB.id])).rejects.toMatchObject(NOT_FOUND);
    await expect(deleteKeywords(a.owner.ctx, b.website.id, [keywordOfB.id])).rejects.toMatchObject(NOT_FOUND);
    expect(await db.keyword.count()).toBe(1);
  });

  it("is refused for viewers", async () => {
    const { editor, viewer, website } = await setupSeoTenant();
    const k = await addKeyword(editor.ctx, website.id, { term: "x" });
    await expect(deleteKeywords(viewer.ctx, website.id, [k.id])).rejects.toMatchObject(FORBIDDEN);
  });
});
