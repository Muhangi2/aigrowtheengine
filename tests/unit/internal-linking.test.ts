import { describe, expect, it } from "vitest";
import type { PageDocument } from "@/lib/pages/document";
import { documentText } from "@/lib/quality/text";
import {
  MIN_SCORE,
  anchorPhrases,
  applyLinks,
  extractExistingLinks,
  maxInternalLinks,
  suggestLinks,
  type LinkablePage,
  type SourcePage,
} from "@/lib/linking/engine";

const BASE = "https://acme.com";
const filler = (topic: string, n: number) =>
  Array.from({ length: n }, (_, i) => ["our", topic, "crew", "arrives", "quickly", "with", "parts", "and", "clear", "pricing"][i % 10]).join(" ") + ".";

function page(id: string, overrides: Partial<LinkablePage> = {}): LinkablePage {
  return {
    id,
    websiteId: "site-1",
    title: id,
    h1: id,
    url: `${BASE}/${id}`,
    slug: id,
    primaryKeyword: null,
    keywords: [],
    templateKey: null,
    templateInputs: null,
    text: "",
    ...overrides,
  };
}

const serviceLocation = (id: string, service: string, location: string, extra: Partial<LinkablePage> = {}) =>
  page(id, {
    title: `${service} in ${location}`,
    h1: `${service} in ${location}`,
    primaryKeyword: `${service} ${location}`.toLowerCase(),
    templateKey: "service-location",
    templateInputs: { service, location },
    text: `${service} in ${location}. ${filler(service.toLowerCase(), 150)} ${location} homeowners trust us.`,
    ...extra,
  });

function source(doc: PageDocument, overrides: Partial<SourcePage> = {}): SourcePage {
  return {
    ...serviceLocation("source", "Emergency plumbing", "Austin"),
    url: `${BASE}/emergency-plumbing-austin`,
    text: documentText(doc),
    document: doc,
    baseUrl: BASE,
    ...overrides,
  };
}

const doc = (bodies: string[], overrides: Partial<PageDocument> = {}): PageDocument => ({
  seoTitle: "Emergency Plumbing in Austin",
  metaDescription: "x",
  slug: "emergency-plumbing-austin",
  h1: "Emergency Plumbing in Austin",
  sections: bodies.map((body, i) => ({ heading: `Section ${i}`, level: "h2" as const, body })),
  faqs: [],
  ...overrides,
});

describe("relevance", () => {
  it("suggests a related page the text already mentions, with that phrase as the anchor", () => {
    const d = doc([`${filler("plumbing", 200)}\n\nWe also offer drain cleaning in Austin for blocked sinks.`]);
    const drains = serviceLocation("drain-cleaning-austin", "Drain cleaning", "Austin");
    const plan = suggestLinks(source(d), [drains]);

    expect(plan.suggestions).toHaveLength(1);
    expect(plan.suggestions[0]).toMatchObject({
      targetPageId: "drain-cleaning-austin",
      anchorText: "drain cleaning in Austin",
      sectionIndex: 0,
      linkable: true,
      context: "We also offer drain cleaning in Austin for blocked sinks.",
    });
    expect(plan.suggestions[0].reasons).toEqual(expect.arrayContaining(['Mentions "drain cleaning in austin"'.replace("drain cleaning in austin", "Drain cleaning in Austin"), "Another service in the same location"]));
    expect(plan.suggestions[0].score).toBeGreaterThanOrEqual(MIN_SCORE);
  });

  it("links siblings (same service elsewhere) using the place name", () => {
    const d = doc([`${filler("plumbing", 200)}\n\nWe also cover Round Rock and the north suburbs.`]);
    const roundRock = serviceLocation("emergency-plumbing-round-rock", "Emergency plumbing", "Round Rock");
    const [s] = suggestLinks(source(d), [roundRock]).suggestions;
    expect(s).toMatchObject({ anchorText: "Round Rock", linkable: true });
    expect(s.reasons).toContain("Same service in another location");
  });

  it("ignores unrelated pages", () => {
    const d = doc([filler("plumbing", 300)]);
    const unrelated = page("kitchen-design", {
      title: "Kitchen design ideas",
      h1: "Kitchen design ideas",
      primaryKeyword: "kitchen design ideas",
      text: "Kitchen design ideas: cabinets, countertops, islands, lighting and colour palettes for modern homes. ".repeat(20),
    });
    expect(suggestLinks(source(d), [unrelated]).suggestions).toEqual([]);
  });

  it("never links to itself, to pages on other websites, to already linked pages or to rejected ones", () => {
    const d = doc([`${filler("plumbing", 200)}\n\nAsk about drain cleaning in Austin or water heater repair in Austin. See [drains](${BASE}/drain-cleaning-austin).`]);
    const self = serviceLocation("source", "Emergency plumbing", "Austin");
    const otherSite = serviceLocation("water-heater-repair-austin", "Water heater repair", "Austin", { websiteId: "site-2" });
    const linkedAlready = serviceLocation("drain-cleaning-austin", "Drain cleaning", "Austin");
    const rejected = serviceLocation("water-heater-austin-2", "Water heater repair", "Austin");
    const plan = suggestLinks(source(d), [self, otherSite, linkedAlready, rejected], { excludeTargetIds: ["water-heater-austin-2"] });
    expect(plan.suggestions).toEqual([]);
    expect(plan.existing).toEqual([{ url: `${BASE}/drain-cleaning-austin`, anchorText: "drains", sectionIndex: 0, targetPageId: "drain-cleaning-austin" }]);
  });

  it("marks unpublished targets as not linkable yet, to prevent broken links", () => {
    const d = doc([`${filler("plumbing", 200)}\n\nWe also offer drain cleaning in Austin.`]);
    const draftTarget = serviceLocation("drain-cleaning-austin", "Drain cleaning", "Austin", { url: null });
    const [s] = suggestLinks(source(d), [draftTarget]).suggestions;
    expect(s).toMatchObject({ targetPageId: "drain-cleaning-austin", linkable: false });
  });

  it("prefers live targets over unpublished ones", () => {
    const d = doc([`${filler("plumbing", 600)}\n\nWe offer drain cleaning in Austin.\n\nAnd water heater repair in Austin.`]);
    const live = serviceLocation("water-heater-repair-austin", "Water heater repair", "Austin");
    const draft = serviceLocation("drain-cleaning-austin", "Drain cleaning", "Austin", { url: null });
    expect(suggestLinks(source(d), [draft, live]).suggestions.map((s) => s.targetPageId)).toEqual(["water-heater-repair-austin", "drain-cleaning-austin"]);
  });

  it("still lists a relevant page the text doesn't mention, for a manual edit", () => {
    const d = doc([filler("plumbing", 400)]);
    const sibling = serviceLocation("emergency-plumbing-georgetown", "Emergency plumbing", "Georgetown", { text: documentText(doc([filler("plumbing", 400)])) });
    const [s] = suggestLinks(source(d), [sibling]).suggestions;
    expect(s).toMatchObject({ sectionIndex: null, linkable: false, anchorText: "Emergency plumbing in Georgetown" });
  });
});

describe("anchor text", () => {
  it("never uses headings, existing links, placeholders or generic phrases", () => {
    const d = doc([
      "## drain cleaning in Austin heading\n\n[drain cleaning in Austin](https://other.com) and [ADD: drain cleaning in Austin price] click here.",
    ]);
    const drains = serviceLocation("drain-cleaning-austin", "Drain cleaning", "Austin");
    const plan = suggestLinks(source(d), [drains]);
    expect(plan.suggestions.every((s) => s.sectionIndex === null)).toBe(true);
    expect(anchorPhrases(page("x", { title: "click here", h1: "Read more", keywords: ["here"] }), page("y"))).toEqual([]);
  });

  it("keeps the source's own capitalisation", () => {
    const d = doc([`${filler("plumbing", 200)}\n\nWe also offer DRAIN CLEANING IN AUSTIN.`]);
    expect(suggestLinks(source(d), [serviceLocation("drain-cleaning-austin", "Drain cleaning", "Austin")]).suggestions[0].anchorText).toBe("DRAIN CLEANING IN AUSTIN");
  });
});

describe("link limits", () => {
  it("scales the budget with length, within 2–8", () => {
    expect(maxInternalLinks(100)).toBe(2);
    expect(maxInternalLinks(750)).toBe(3);
    expect(maxInternalLinks(1500)).toBe(6);
    expect(maxInternalLinks(10_000)).toBe(8);
  });

  const services = ["Drain cleaning", "Water heater repair", "Leak detection", "Sewer repair", "Toilet repair", "Pipe replacement", "Garbage disposal repair", "Gas line repair", "Repiping", "Sump pump repair"];
  const targets = services.map((s) => serviceLocation(s.toLowerCase().replace(/ /g, "-"), s, "Austin"));
  const mentions = services.map((s) => `We also handle ${s.toLowerCase()} in Austin.`);

  it("never exceeds the budget, counting links already on the page", () => {
    const bodies = [filler("plumbing", 700), ...mentions];
    const plan = suggestLinks(source(doc(bodies)), targets);
    expect(plan.limit.max).toBe(maxInternalLinks(700 + mentions.join(" ").split(" ").length));
    expect(plan.suggestions.length).toBe(plan.limit.max);

    const withExisting = doc([`${filler("plumbing", 700)} See [our blog](${BASE}/blog) and [about us](${BASE}/about).`, ...mentions]);
    const plan2 = suggestLinks(source(withExisting), targets);
    expect(plan2.limit.existing).toBe(2);
    expect(plan2.suggestions.length).toBe(plan2.limit.max - 2);
  });

  it("places at most one link per paragraph and two per section, one per target", () => {
    // All mentions in one paragraph of one section.
    const crowded = doc([`${filler("plumbing", 1500)}\n\n${mentions.join(" ")}`]);
    const plan = suggestLinks(source(crowded), targets);
    const placed = plan.suggestions.filter((s) => s.sectionIndex !== null);
    expect(placed).toHaveLength(1); // one paragraph → one link

    const sections = doc([`${filler("plumbing", 1500)}\n\n${mentions.slice(0, 5).join("\n\n")}`]);
    const plan2 = suggestLinks(source(sections), targets);
    expect(plan2.suggestions.filter((s) => s.sectionIndex === 0)).toHaveLength(2); // two per section
    expect(new Set(plan2.suggestions.map((s) => s.targetPageId)).size).toBe(plan2.suggestions.length);
  });
});

describe("applying links", () => {
  it("inserts Markdown links at the anchors and reports what couldn't be placed", () => {
    const d = doc(["We also offer drain cleaning in Austin. See [our team](https://acme.com/about)."]);
    const { document, applied, skipped } = applyLinks(d, [
      { id: "l1", sectionIndex: 0, anchorText: "drain cleaning in Austin", url: `${BASE}/drain-cleaning-austin` },
      { id: "l2", sectionIndex: 0, anchorText: "kitchen design", url: `${BASE}/kitchen` },
    ]);
    expect(document.sections[0].body).toBe(`We also offer [drain cleaning in Austin](${BASE}/drain-cleaning-austin). See [our team](https://acme.com/about).`);
    expect(applied).toEqual(["l1"]);
    expect(skipped).toEqual(["l2"]);
  });

  it("doesn't link text that's already inside a link, and finds anchors in other sections if the text moved", () => {
    const d = doc(["See [drain cleaning in Austin](https://acme.com/x).", "Ask about drain cleaning in Austin today."]);
    const { document, applied } = applyLinks(d, [{ id: "l1", sectionIndex: 0, anchorText: "drain cleaning in Austin", url: `${BASE}/drains` }]);
    expect(applied).toEqual(["l1"]);
    expect(document.sections[0].body).toBe("See [drain cleaning in Austin](https://acme.com/x).");
    expect(document.sections[1].body).toBe(`Ask about [drain cleaning in Austin](${BASE}/drains) today.`);
  });

  it("finds existing links, including relative ones, and matches them to pages", () => {
    const d = doc(["See [drains](/drain-cleaning-austin) and [Google](https://google.com)."]);
    expect(extractExistingLinks(d, BASE, [page("drain-cleaning-austin")])).toEqual([
      { url: `${BASE}/drain-cleaning-austin`, anchorText: "drains", sectionIndex: 0, targetPageId: "drain-cleaning-austin" },
    ]);
  });
});
