import { describe, expect, it } from "vitest";
import { extractEntities, type EntityInput } from "@/lib/entities/extract";
import { buildFaqJsonLd } from "@/lib/pages/document";
import { buildStructuredData, type StructuredDataInput } from "@/lib/schema/structured-data";
import { validateStructuredData } from "@/lib/schema/validate";

const document = {
  seoTitle: "Emergency Plumbing in Austin, TX | Acme Plumbing",
  metaDescription: "Emergency plumbing in Austin from Acme Plumbing. Leaks and bursts fixed fast across the city and Round Rock.",
  h1: "Emergency Plumbing in Austin",
  slug: "emergency-plumbing-austin",
  sections: [{ heading: "Help", level: "h2" as const, body: "Acme Plumbing fixes leaks across Austin and Round Rock for homeowners." }],
  faqs: [{ question: "Do you work weekends?", answer: "Yes, every weekend." }],
};
const website = {
  name: "Acme Plumbing",
  baseUrl: "https://acme-plumbing.com",
  domain: "acme-plumbing.com",
  businessDescription: "Family-owned plumbers in Austin since 2004.",
  defaultLanguage: "en",
  services: ["Emergency plumbing"],
  targetLocations: ["Austin", "Round Rock"],
  targetAudience: "homeowners",
};
const page = { templateKey: "service-location", templateInputs: { service: "Emergency plumbing", location: "Austin" }, primaryKeyword: null };
const canonicalUrl = "https://acme-plumbing.com/emergency-plumbing-austin";

function build(overrides: Partial<StructuredDataInput> = {}, entityOverrides: Partial<EntityInput> = {}) {
  const entities = extractEntities({ document, website, page, ...entityOverrides });
  return buildStructuredData({ document, website, page, entities, canonicalUrl, ...overrides });
}
const block = (blocks: ReturnType<typeof build>, type: string) => blocks.find((b) => b.type === type)?.jsonLd as Record<string, unknown> & { about?: unknown[]; mentions?: unknown[]; itemListElement?: unknown[] } | undefined;

describe("buildStructuredData", () => {
  it("builds the standard graph for a service + location page", () => {
    const blocks = build();
    expect(blocks.map((b) => b.type)).toEqual(["Organization", "WebSite", "WebPage", "BreadcrumbList", "Service", "FAQPage"]);
    expect(blocks.every((b) => b.origin === "built" && b.jsonLd["@context"] === "https://schema.org")).toBe(true);
  });

  it("links the nodes by @id", () => {
    const blocks = build();
    const org = block(blocks, "Organization")!;
    expect(org).toMatchObject({ "@id": "https://acme-plumbing.com/#organization", url: "https://acme-plumbing.com/", description: website.businessDescription });
    const webpage = block(blocks, "WebPage")!;
    expect(webpage).toMatchObject({
      url: canonicalUrl,
      name: document.seoTitle,
      description: document.metaDescription,
      inLanguage: "en",
      publisher: { "@id": org["@id"] },
      breadcrumb: { "@id": `${canonicalUrl}#breadcrumb` },
    });
    expect(webpage.about?.[0]).toEqual({ "@id": `${canonicalUrl}#service` });
  });

  it("describes the service with its provider, area served and audience", () => {
    const service = block(build(), "Service")!;
    expect(service).toMatchObject({
      name: "Emergency Plumbing in Austin",
      serviceType: "Emergency plumbing",
      provider: { "@id": "https://acme-plumbing.com/#organization" },
      // A local page serves its own location, not every place it mentions.
      areaServed: [{ "@type": "Place", name: "Austin" }],
      audience: { "@type": "Audience", audienceType: "homeowners" },
    });
  });

  it("puts other covered entities in WebPage.mentions", () => {
    const mentions = block(build(), "WebPage")!.mentions as { name?: string }[];
    expect(mentions.map((m) => m.name)).toContain("Round Rock");
  });

  it("builds breadcrumbs and FAQ markup from the page", () => {
    const blocks = build();
    expect(block(blocks, "BreadcrumbList")!.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: "https://acme-plumbing.com/" },
      { "@type": "ListItem", position: 2, name: document.h1, item: canonicalUrl },
    ]);
    expect(block(blocks, "FAQPage")).toMatchObject(buildFaqJsonLd(document.faqs)!);
  });

  it("has no Service block for comparison pages", () => {
    const comparisonPage = { templateKey: "comparison", templateInputs: { subject: "Tankless heaters", alternatives: ["Tank heaters"] }, primaryKeyword: null };
    const blocks = build({ page: comparisonPage }, { page: comparisonPage });
    expect(blocks.some((b) => b.type === "Service")).toBe(false);
    expect(block(blocks, "WebPage")!.about).toEqual([{ "@type": "Thing", name: "Tankless heaters" }]);
  });

  it("replaces AI blocks of types it builds, and keeps valid others", () => {
    const blocks = build({
      aiBlocks: [
        { type: "FAQPage", jsonLd: { "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Invented?" }] } },
        { type: "Service", jsonLd: { "@type": "Service", name: "AI service" } },
        { type: "LocalBusiness", jsonLd: { "@type": "LocalBusiness", name: "Acme Plumbing", address: "1 Main St" } },
      ],
    });
    expect(blocks.filter((b) => b.type === "FAQPage")).toHaveLength(1);
    expect(block(blocks, "Service")!.name).not.toBe("AI service");
    expect(blocks.find((b) => b.type === "LocalBusiness")).toMatchObject({ origin: "ai", jsonLd: { "@context": "https://schema.org" } });
  });

  it("leaves out properties it has no value for", () => {
    const blocks = build({ website: { ...website, businessDescription: null }, document: { ...document, metaDescription: "", faqs: [] } });
    expect(block(blocks, "Organization")).not.toHaveProperty("description");
    expect(block(blocks, "WebPage")).not.toHaveProperty("description");
    expect(blocks.some((b) => b.type === "FAQPage")).toBe(false);
  });

  it("produces markup that passes validation", () => {
    expect(validateStructuredData(build(), { domain: website.domain, faqs: document.faqs })).toEqual([]);
  });
});

describe("validateStructuredData", () => {
  const ctx = { domain: "acme-plumbing.com", faqs: document.faqs };
  const ld = (jsonLd: Record<string, unknown>) => [{ type: String(jsonLd["@type"]), jsonLd: { "@context": "https://schema.org", ...jsonLd } }];

  it("requires the schema.org context, @type and required properties", () => {
    const issues = validateStructuredData([{ type: "Service", jsonLd: { "@type": "Service" } }], ctx);
    expect(issues.map((i) => i.message)).toEqual(expect.arrayContaining([expect.stringMatching(/@context/), expect.stringMatching(/missing name/)]));
  });

  it("fails empty values and off-site URLs", () => {
    const issues = validateStructuredData(ld({ "@type": "WebPage", name: "x", url: "https://evil.example/page", description: "" }), ctx);
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ severity: "fail", message: expect.stringMatching(/empty values at description/) }),
        expect.objectContaining({ severity: "fail", message: expect.stringMatching(/outside acme-plumbing.com/) }),
      ]),
    );
  });

  it("allows sameAs links to other sites and subdomains for page URLs", () => {
    expect(validateStructuredData(ld({ "@type": "Organization", name: "Acme", url: "https://shop.acme-plumbing.com/", sameAs: ["https://facebook.com/acme"] }), ctx)).toEqual([]);
  });

  it("checks breadcrumb order", () => {
    const issues = validateStructuredData(ld({ "@type": "BreadcrumbList", itemListElement: [{ position: 2, name: "Home", item: "https://acme-plumbing.com/" }] }), ctx);
    expect(issues[0]).toMatchObject({ severity: "fail", message: expect.stringMatching(/positions/) });
  });

  it("fails FAQ markup that doesn't match the visible FAQs", () => {
    const issues = validateStructuredData([{ type: "FAQPage", jsonLd: buildFaqJsonLd([{ question: "Old?", answer: "Old." }])! }], ctx);
    expect(issues[0].message).toMatch(/aren't on the page/);
  });

  it("warns when markup can't qualify for rich results", () => {
    const issues = validateStructuredData(ld({ "@type": "LocalBusiness", name: "Acme" }), ctx);
    expect(issues).toEqual([expect.objectContaining({ severity: "warn", message: expect.stringMatching(/no an address|address/) })]);
  });

  it("warns about duplicate blocks of one type", () => {
    const issues = validateStructuredData([...ld({ "@type": "Article", headline: "a", author: "x", datePublished: "2026-01-01" }), ...ld({ "@type": "Article", headline: "b", author: "x", datePublished: "2026-01-01" })], ctx);
    expect(issues).toEqual([expect.objectContaining({ severity: "warn", message: "There are 2 Article blocks." })]);
  });
});
