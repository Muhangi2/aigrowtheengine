import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageDocument } from "@/lib/pages/document";
import { db, resetDatabase } from "../helpers/db";
import { resetIdentity, signInAs } from "../helpers/identity";
import { createPageWithDocument, prose } from "../helpers/pages";
import { setupSeoTenant } from "../helpers/seo";

vi.mock("@/server/auth/clerk", async () => (await import("../helpers/identity")).clerkMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const linking = await import("@/server/linking/linking.service");
const actions = await import("@/app/(app)/dashboard/pages/actions");

beforeEach(async () => {
  await resetDatabase();
  resetIdentity();
});

afterAll(async () => {
  await db.$disconnect();
});

function pageDoc(h1: string, slug: string, body: string): PageDocument {
  return {
    seoTitle: `${h1} | Acme Site`,
    metaDescription: `${h1} from Acme Site.`,
    slug,
    h1,
    sections: [
      { heading: "Overview", level: "h2", body: `${prose(slug.length, 400)}\n\n${body}` },
      { heading: "Details", level: "h2", body: prose(slug.length + 7, 400) },
    ],
    faqs: [],
  };
}

type Tenant = Awaited<ReturnType<typeof setupSeoTenant>>;

async function makePage(t: Tenant, h1: string, slug: string, body: string, live: boolean) {
  const { page, version } = await createPageWithDocument(t, pageDoc(h1, slug, body));
  if (live) {
    await db.page.update({
      where: { id: page.id },
      data: { status: "PUBLISHED", publishedUrl: `${t.website.baseUrl}/${slug}/`, externalStatus: "publish", externalId: slug },
    });
  }
  return { page, version };
}

/** A source page that mentions two published pages and one unpublished page. */
async function setup(name = "Acme") {
  const t = await setupSeoTenant(name);
  const source = await makePage(
    t,
    "Emergency Plumbing in Austin",
    "emergency-plumbing-austin",
    "We also offer drain cleaning in Austin for blocked sinks.\n\nOur water heater repair in Austin team is on call.\n\nLeak detection in Austin uses thermal cameras.",
    false,
  );
  const drains = await makePage(t, "Drain Cleaning in Austin", "drain-cleaning-austin", "Blocked drains cleared fast.", true);
  const heaters = await makePage(t, "Water Heater Repair in Austin", "water-heater-repair-austin", "Hot water restored.", true);
  const leaks = await makePage(t, "Leak Detection in Austin", "leak-detection-austin", "Find hidden leaks.", false);
  return { ...t, source, drains, heaters, leaks };
}

describe("finding suggestions", () => {
  it("suggests related pages on the same website, with anchors found in the text", async () => {
    const t = await setup();
    const links = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);

    const byTarget = Object.fromEntries(links.suggestions.map((s) => [s.targetPage.title, s]));
    expect(byTarget["Drain Cleaning in Austin"]).toMatchObject({ anchorText: "drain cleaning in Austin", sectionIndex: 0, linkable: true });
    expect(byTarget["Water Heater Repair in Austin"]).toMatchObject({ anchorText: "water heater repair in Austin", linkable: true });
    // Not published yet: suggested, but can't be inserted (it would be a broken link). All three
    // mentions are in one section, which allows two links, so it's offered for a manual edit.
    expect(byTarget["Leak Detection in Austin"]).toMatchObject({ sectionIndex: null, linkable: false });

    const stored = await db.internalLink.findMany({ where: { sourcePageId: t.source.page.id } });
    expect(stored.every((l) => l.status === "SUGGESTED" && l.websiteId === t.website.id && l.sourceVersionId === t.source.version.id)).toBe(true);
    expect(stored.every((l) => l.reasons.length > 0 && l.score >= 0.3)).toBe(true);
  });

  it("keeps to the link budget for the page's length", async () => {
    const t = await setupSeoTenant("Acme");
    const services = ["Drain Cleaning", "Water Heater Repair", "Leak Detection", "Sewer Repair", "Toilet Repair", "Pipe Replacement"];
    for (const s of services) await makePage(t, `${s} in Austin`, `${s.toLowerCase().replace(/ /g, "-")}-austin`, "x", true);
    const source = await makePage(t, "Emergency Plumbing in Austin", "emergency-plumbing-austin", services.map((s) => `We offer ${s.toLowerCase()} in Austin.`).join("\n\n"), false);

    const links = await linking.refreshLinkSuggestions(t.editor.ctx, source.page.id);
    expect(links.limit.max).toBe(3); // ~830 words
    expect(links.suggestions).toHaveLength(3);
  });

  it("never suggests pages from another website or organization", async () => {
    const a = await setup("Alpha");
    const b = await setupSeoTenant("Bravo");
    await makePage(b, "Gas Line Repair in Austin", "gas-line-repair-austin", "x", true);
    const otherSite = await db.website.create({
      data: { organizationId: a.org.id, clientWorkspaceId: a.workspace.id, name: "Other", baseUrl: "https://other.com", domain: "other.com" },
    });
    await db.page.create({ data: { organizationId: a.org.id, websiteId: otherSite.id, title: "Drain Cleaning in Austin", slug: "drain-cleaning-austin" } });

    const links = await linking.refreshLinkSuggestions(a.editor.ctx, a.source.page.id);
    expect(links.suggestions.map((s) => s.targetPage.id).sort()).toEqual([a.drains.page.id, a.heaters.page.id, a.leaks.page.id].sort());
  });

  it("can't link pages on different websites even directly in the database", async () => {
    const t = await setup();
    const otherSite = await db.website.create({
      data: { organizationId: t.org.id, clientWorkspaceId: t.workspace.id, name: "Other", baseUrl: "https://other.com", domain: "other.com" },
    });
    const foreign = await db.page.create({ data: { organizationId: t.org.id, websiteId: otherSite.id, title: "X", slug: "x" } });
    await expect(
      db.internalLink.create({
        data: { organizationId: t.org.id, websiteId: t.website.id, sourcePageId: t.source.page.id, targetPageId: foreign.id, anchorText: "x" },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("records links already in the text and flags those whose target isn't live", async () => {
    const t = await setupSeoTenant("Acme");
    const drains = await makePage(t, "Drain Cleaning in Austin", "drain-cleaning-austin", "x", true);
    const leaks = await makePage(t, "Leak Detection in Austin", "leak-detection-austin", "x", false);
    const source = await makePage(
      t,
      "Emergency Plumbing in Austin",
      "emergency-plumbing-austin",
      `See [our drain service](${t.website.baseUrl}/drain-cleaning-austin/) and [leak checks](/leak-detection-austin).`,
      false,
    );

    const links = await linking.refreshLinkSuggestions(t.editor.ctx, source.page.id);
    expect(links.applied.map((l) => [l.targetPage.id, l.anchorText])).toEqual([[drains.page.id, "our drain service"]]);
    expect(links.broken.map((l) => [l.targetPage.id, l.anchorText])).toEqual([[leaks.page.id, "leak checks"]]);
    expect(links.suggestions.find((s) => s.targetPage.id === drains.page.id)).toBeUndefined(); // already linked
  });

  it("respects rejected suggestions on later refreshes, and can undo a rejection", async () => {
    const t = await setup();
    const first = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    const drains = first.suggestions.find((s) => s.targetPage.id === t.drains.page.id)!;
    await linking.rejectLinkSuggestion(t.editor.ctx, drains.id);

    const second = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    expect(second.suggestions.find((s) => s.targetPage.id === t.drains.page.id)).toBeUndefined();
    expect(second.rejected.map((l) => l.targetPage.id)).toEqual([t.drains.page.id]);

    await linking.restoreLinkSuggestion(t.editor.ctx, drains.id);
    const third = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    expect(third.suggestions.find((s) => s.targetPage.id === t.drains.page.id)).toBeDefined();
  });

  it("shows pages linking here (inbound)", async () => {
    const t = await setup();
    await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    const drainsView = await linking.getPageLinks(t.viewer.ctx, t.drains.page.id);
    expect(drainsView.inbound.map((l) => l.sourcePage.id)).toEqual([t.source.page.id]);
  });
});

describe("applying suggestions", () => {
  it("inserts only the chosen links, as a new version, and marks them applied", async () => {
    const t = await setup();
    const links = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    const drains = links.suggestions.find((s) => s.targetPage.id === t.drains.page.id)!;
    const heaters = links.suggestions.find((s) => s.targetPage.id === t.heaters.page.id)!;

    const result = await linking.applyLinkSuggestions(t.editor.ctx, t.source.page.id, { baseVersionId: t.source.version.id, linkIds: [drains.id] });
    expect(result).toEqual({ versionNumber: 2, applied: 1, skipped: 0 });

    const page = await db.page.findUniqueOrThrow({ where: { id: t.source.page.id }, include: { currentVersion: true } });
    expect(page.currentVersion!.content).toContain(`[drain cleaning in Austin](${t.website.baseUrl}/drain-cleaning-austin/)`);
    expect(page.currentVersion!.content).not.toContain("](https://acme-site.com/water-heater"); // not chosen
    expect(page.currentVersion!.changeSummary).toBe("Added 1 internal link");

    expect(await db.internalLink.findUniqueOrThrow({ where: { id: drains.id } })).toMatchObject({ status: "APPLIED", appliedVersionId: page.currentVersionId, reviewedById: t.editor.user.id });
    expect((await db.internalLink.findUniqueOrThrow({ where: { id: heaters.id } })).status).toBe("SUGGESTED");
    expect(await db.auditEvent.count({ where: { action: "page.internal_links_added" } })).toBe(1);

    // The next refresh sees it as an existing link, not a new suggestion.
    const after = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    expect(after.applied.map((l) => l.targetPage.id)).toEqual([t.drains.page.id]);
  });

  it("refuses links to pages that aren't published", async () => {
    const t = await setup();
    const links = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    const leaks = links.suggestions.find((s) => s.targetPage.id === t.leaks.page.id)!;
    await expect(linking.applyLinkSuggestions(t.editor.ctx, t.source.page.id, { baseVersionId: t.source.version.id, linkIds: [leaks.id] })).rejects.toMatchObject({
      name: "ConflictError",
      message: expect.stringContaining("isn't published yet"),
    });
  });

  it("refuses to apply against an outdated version", async () => {
    const t = await setup();
    const links = await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    const ids = links.suggestions.filter((s) => s.linkable).map((s) => s.id);
    await linking.applyLinkSuggestions(t.editor.ctx, t.source.page.id, { baseVersionId: t.source.version.id, linkIds: [ids[0]] });
    await expect(linking.applyLinkSuggestions(t.editor.ctx, t.source.page.id, { baseVersionId: t.source.version.id, linkIds: [ids[1]] })).rejects.toMatchObject({
      name: "ConflictError",
    });
  });

  it("needs editor permissions to refresh or apply; viewers can review", async () => {
    const t = await setup();
    await expect(linking.refreshLinkSuggestions(t.viewer.ctx, t.source.page.id)).rejects.toMatchObject({ name: "ForbiddenError" });
    await linking.refreshLinkSuggestions(t.editor.ctx, t.source.page.id);
    const view = await linking.getPageLinks(t.viewer.ctx, t.source.page.id);
    expect(view.suggestions.length).toBeGreaterThan(0);

    signInAs(t.viewer.externalUserId, t.org.externalId);
    expect(await actions.applyLinksAction(t.source.page.id, { baseVersionId: t.source.version.id, linkIds: [view.suggestions[0].id] })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });

  it("can't touch another organization's pages or suggestions", async () => {
    const a = await setup("Alpha");
    const b = await setup("Bravo");
    const linksB = await linking.refreshLinkSuggestions(b.editor.ctx, b.source.page.id);
    await expect(linking.refreshLinkSuggestions(a.owner.ctx, b.source.page.id)).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(linking.rejectLinkSuggestion(a.owner.ctx, linksB.suggestions[0].id)).rejects.toMatchObject({ name: "NotFoundError" });
    await expect(
      linking.applyLinkSuggestions(a.owner.ctx, a.source.page.id, { baseVersionId: a.source.version.id, linkIds: [linksB.suggestions[0].id] }),
    ).rejects.toMatchObject({ name: "NotFoundError" });
  });
});
