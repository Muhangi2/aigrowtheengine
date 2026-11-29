import { describe, expect, it } from "vitest";
import { buildFaqJsonLd, type PageDocument } from "@/lib/pages/document";
import { runQualityChecks, type QualityInput } from "@/lib/quality";
import { detectClaims, detectResearchCitations } from "@/lib/quality/claims";
import { containment, shingles } from "@/lib/quality/similarity";
import { documentText } from "@/lib/quality/text";

/** Varied, deterministic prose (each 5-word run is unique, like real writing). */
function prose(seed: number, n: number): string {
  const vocab = "leak pipe water heater drain valve pressure repair install inspect crew truck parts quote visit kitchen bathroom basement flood damage mold safety code permit tank boiler shower faucet toilet sewer line camera trench replace fitting copper pex joint seal flow noise winter frozen thaw burst emergency weekend night call booking arrival estimate invoice warranty clean tidy careful honest local family owner manager neighbor street avenue district suburb county route bridge river hill park market school office store".split(" ");
  let x = seed;
  return Array.from({ length: n }, () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return vocab[x % vocab.length];
  }).join(" ") + ".";
}

const para = (topic: string, n = 60) =>
  Array.from({ length: n }, (_, i) => ["our", topic, "team", "handles", "every", "job", "carefully", "for", "local", "homeowners"][i % 10]).join(" ") + ".";

/** A page that passes every check. */
function goodDoc(overrides: Partial<PageDocument> = {}): PageDocument {
  const faqs = [
    { question: "How quickly can Acme Plumbing reach me in Austin?", answer: "Usually within the hour across central Austin." },
    { question: "Do you work weekends in Austin?", answer: "Yes, Acme Plumbing works every weekend." },
  ];
  return {
    seoTitle: "Emergency Plumbing in Austin, TX | Acme Plumbing",
    metaDescription:
      "Emergency plumbing in Austin from Acme Plumbing, family-owned since 2004. Leaks, bursts and blockages fixed fast. See areas covered and how to book.",
    slug: "emergency-plumbing-austin",
    h1: "Emergency Plumbing in Austin",
    sections: [
      { heading: "Fast help for plumbing emergencies", level: "h2", body: `Acme Plumbing provides emergency plumbing across Austin. ${para("plumbing", 120)}` },
      { heading: "Areas of Austin we cover", level: "h2", body: `From downtown Austin to Round Rock, we cover the whole metro. ${para("austin", 120)} See our [drain cleaning service in Austin](https://acme-plumbing.com/drain-cleaning-austin).` },
      { heading: "What happens when you call", level: "h2", body: para("process", 120) },
      { heading: "Pricing", level: "h3", body: "Our call-out fee is $89, and we quote before starting any work." },
    ],
    faqs,
    ...overrides,
  };
}

function input(overrides: Partial<QualityInput> = {}, doc: Partial<PageDocument> = {}): QualityInput {
  const document = goodDoc(doc);
  return {
    document,
    website: {
      name: "Acme Plumbing",
      baseUrl: "https://acme-plumbing.com",
      domain: "acme-plumbing.com",
      businessDescription: "Family-owned plumbing company in Austin.",
      approvedFacts: ["Family-owned since 2004", "Call-out fee $89"],
    },
    page: { templateKey: "service-location", templateInputs: { service: "Emergency plumbing", location: "Austin" }, primaryKeyword: "emergency plumbing austin", minWords: 300 },
    internalLinks: [],
    structuredData: [{ type: "FAQPage", jsonLd: buildFaqJsonLd(document.faqs)! }],
    sources: [],
    knownUrls: [{ url: "https://acme-plumbing.com/drain-cleaning-austin", title: "Drain cleaning in Austin" }],
    otherPages: [],
    ...overrides,
  };
}

const byId = (report: ReturnType<typeof runQualityChecks>, id: string) =>
  [...report.failed, ...report.warnings, ...report.passed].find((c) => c.id === id)!;

describe("quality report", () => {
  it("passes a well-formed page and still requires human review", () => {
    const report = runQualityChecks(input());
    expect(report.failed).toEqual([]);
    expect(report.warnings.map((w) => `${w.id}: ${w.message}`)).toEqual([]);
    expect(report.status).toBe("ready_for_review");
    expect(report.humanReviewRequired).toBe(true);
    expect(report.summary).toEqual({ passed: 12, warnings: 0, failed: 0 });
    expect(report.disclaimer).toMatch(/must review and approve/);
  });

  it("is deterministic", () => {
    const now = new Date("2026-11-29T00:00:00Z");
    expect(runQualityChecks(input(), now)).toEqual(runQualityChecks(input(), now));
  });

  it("blocks on any failure, and collects suggestions from failures first", () => {
    const report = runQualityChecks(input({}, { seoTitle: "x".repeat(90) }));
    expect(report.status).toBe("blocked");
    expect(report.failed.map((c) => c.id)).toContain("seo_title");
    expect(report.suggestions[0]).toMatch(/Shorten it/);
  });

  it("marks warnings-only reports as needing attention", () => {
    // 64 characters: may be truncated, but not blocking.
    const report = runQualityChecks(input({}, { seoTitle: "Emergency Plumbing in Austin, TX | Acme Plumbing Family Business" }));
    expect(report.failed).toEqual([]);
    expect(report.status).toBe("needs_attention");
  });
});

describe("individual checks", () => {
  it("required fields", () => {
    const report = runQualityChecks(input({}, { h1: "", sections: [{ heading: "Intro", level: "h2", body: "" }] }));
    expect(byId(report, "required_fields")).toMatchObject({ status: "fail", message: expect.stringContaining("H1") });
  });

  it.each([
    ["Short", "fail"],
    ["Emergency Plumbing Austin", "warn"], // 25 characters: short
    ["Emergency Plumbing in Austin, TX: Fast Local Help 24 Hours From Acme Plumbing", "fail"],
  ])("SEO title %j → %s", (seoTitle, status) => {
    expect(byId(runQualityChecks(input({}, { seoTitle })), "seo_title").status).toBe(status);
  });

  it.each([
    ["Too short.", "fail"],
    ["Emergency plumbing in Austin from Acme Plumbing. Fast help with leaks and bursts.", "warn"],
    ["x".repeat(200), "fail"],
  ])("meta description %j → %s", (metaDescription, status) => {
    expect(byId(runQualityChecks(input({}, { metaDescription })), "meta_description").status).toBe(status);
  });

  it.each([
    ["Emergency_Plumbing", "fail"],
    ["plumbing-plumbing-austin-emergency", "warn"],
    ["drain-repairs", "warn"],
  ])("slug %j → %s", (slug, status) => {
    expect(byId(runQualityChecks(input({}, { slug })), "url_slug").status).toBe(status);
  });

  it("heading structure: headings inside text and skipped levels fail", () => {
    const doc = goodDoc();
    const embedded = runQualityChecks(input({}, { sections: [{ ...doc.sections[0], body: "## Sneaky heading\nText." }, ...doc.sections.slice(1)] }));
    expect(byId(embedded, "heading_structure")).toMatchObject({ status: "fail", details: ["## Sneaky heading"] });
    const skipped = runQualityChecks(input({}, { sections: [{ ...doc.sections[0], level: "h3" }, ...doc.sections.slice(1)] }));
    expect(byId(skipped, "heading_structure").status).toBe("fail");
  });

  it("canonical URL: clean, on the site's domain, and unique", () => {
    const clash = runQualityChecks(
      input({ otherPages: [{ pageId: "p2", title: "Old page", slug: "emergency-plumbing-austin", seoTitle: null, metaDescription: null, text: "unrelated words entirely" }] }),
    );
    expect(byId(clash, "canonical_url")).toMatchObject({ status: "fail", message: expect.stringContaining("Old page") });
    const http = runQualityChecks(input({ website: { ...input().website, baseUrl: "http://acme-plumbing.com" } }));
    expect(byId(http, "canonical_url").status).toBe("warn");
    expect(byId(runQualityChecks(input()), "canonical_url").message).toBe("https://acme-plumbing.com/emergency-plumbing-austin");
  });

  it("JSON-LD: required properties and FAQ markup matching the visible FAQs", () => {
    const stale = runQualityChecks(input({ structuredData: [{ type: "FAQPage", jsonLd: buildFaqJsonLd([{ question: "Old question?", answer: "Old." }])! }] }));
    expect(byId(stale, "json_ld")).toMatchObject({ status: "fail", message: expect.stringContaining("aren't on the page") });
    const broken = runQualityChecks(input({ structuredData: [{ type: "Service", jsonLd: { "@type": "Service" } }] }));
    expect(byId(broken, "json_ld").message).toMatch(/@context/);
    expect(byId(broken, "json_ld").message).toMatch(/missing name/);
  });

  it("business information: placeholders and template topics", () => {
    const doc = goodDoc();
    const placeholder = runQualityChecks(input({}, { sections: [...doc.sections, { heading: "Hours", level: "h2", body: "Open [ADD: opening hours]." }] }));
    expect(byId(placeholder, "business_information")).toMatchObject({ status: "fail", details: ["[ADD: opening hours]"] });
    const noLocation = runQualityChecks(input({}, { seoTitle: "Emergency Plumbing Services | Acme Plumbing Co.", h1: "Emergency Plumbing Services" }));
    expect(byId(noLocation, "business_information").message).toMatch(/location "Austin" isn't in the title or H1/);
  });

  it("duplicate content: flags near-duplicates that only swap the city", () => {
    // A realistic page: varied prose that names the city now and then.
    const sections = [1, 2, 3, 4].map((i) => ({ heading: `Section ${i}`, level: "h2" as const, body: `${prose(i, 150)} Serving Austin homeowners. ${prose(i + 10, 150)}` }));
    const page = goodDoc({ sections });
    const roundRock: PageDocument = JSON.parse(JSON.stringify(page).replace(/Austin/g, "Round Rock"));
    const report = runQualityChecks(
      input(
        { otherPages: [{ pageId: "p2", title: "Emergency Plumbing in Round Rock", slug: "emergency-plumbing-round-rock", seoTitle: "Other title", metaDescription: "Other", text: documentText(roundRock) }] },
        { sections },
      ),
    );
    expect(byId(report, "duplicate_content")).toMatchObject({ status: "fail", details: [expect.stringMatching(/% overlap with "Emergency Plumbing in Round Rock"/)] });
  });

  it("duplicate content: different pages pass, identical titles fail", () => {
    const different = runQualityChecks(input({ otherPages: [{ pageId: "p2", title: "Water heaters", slug: "water-heaters", seoTitle: "Water Heaters", metaDescription: "x", text: para("heater", 300).replace(/our|team|handles/g, "zz") }] }));
    expect(byId(different, "duplicate_content").status).toBe("pass");
    const sameTitle = runQualityChecks(input({ otherPages: [{ pageId: "p2", title: "Other", slug: "other", seoTitle: goodDoc().seoTitle, metaDescription: null, text: "nothing alike" }] }));
    expect(byId(sameTitle, "duplicate_content").status).toBe("fail");
  });

  it("internal links: external, self, unknown, generic and irrelevant links", () => {
    const report = runQualityChecks(
      input({
        internalLinks: [
          { anchorText: "competitor", targetUrl: "https://other.com/page" },
          { anchorText: "this page", targetUrl: "https://acme-plumbing.com/emergency-plumbing-austin" },
        ],
      }),
    );
    expect(byId(report, "internal_links")).toMatchObject({ status: "fail" });
    const warnings = runQualityChecks(
      input({ internalLinks: [{ anchorText: "click here", targetUrl: "https://acme-plumbing.com/water-heaters" }, { anchorText: "kitchen remodels", targetUrl: "https://acme-plumbing.com/drain-cleaning-austin" }] }),
    );
    const links = byId(warnings, "internal_links");
    expect(links.status).toBe("warn");
    expect(links.message).toMatch(/don't know exist/);
    expect(links.message).toMatch(/generic anchor text/);
    expect(links.message).toMatch(/unrelated to the target page/);
  });

  it("unsupported claims: invented specifics fail; approved facts pass", () => {
    const doc = goodDoc();
    const report = runQualityChecks(
      input({}, { sections: [...doc.sections, { heading: "Why us", level: "h2", body: "Trusted by 5,000 customers with a 4.9/5 rating. Call (512) 555-0199. 98% of jobs fixed first time." }] }),
    );
    const claims = byId(report, "unsupported_claims");
    expect(claims.status).toBe("fail");
    expect(claims.details!.join("\n")).toMatch(/count: .*5,000 customers/);
    expect(claims.details!.join("\n")).toMatch(/phone/);
    expect(claims.details!.join("\n")).toMatch(/percentage/);
    // "$89" and "since 2004" are approved facts, so the base page passes.
    expect(byId(runQualityChecks(input()), "unsupported_claims").status).toBe("pass");
  });

  it("unsupported claims: marketing absolutes are warnings", () => {
    const doc = goodDoc();
    const report = runQualityChecks(input({}, { sections: [...doc.sections, { heading: "Why us", level: "h2", body: "We are the best plumbers in Austin, fully licensed, available 24/7." }] }));
    expect(byId(report, "unsupported_claims")).toMatchObject({ status: "warn" });
    const approved = runQualityChecks(
      input({ website: { ...input().website, approvedFacts: [...input().website.approvedFacts, "Licensed in Texas", "Available 24/7"] } }, { sections: [...doc.sections, { heading: "Why us", level: "h2", body: "We're licensed and available 24/7." }] }),
    );
    expect(byId(approved, "unsupported_claims").status).toBe("pass");
  });

  it("research references: research claims need sources", () => {
    const doc = goodDoc();
    const report = runQualityChecks(input({}, { sections: [...doc.sections, { heading: "Why act fast", level: "h2", body: "Studies show that leaks cause most water damage." }] }));
    expect(byId(report, "research_references")).toMatchObject({ status: "fail" });
    const withSource = runQualityChecks(
      input({ sources: [{ title: "Insurance study", url: "https://example.org/study" }] }, { sections: [...doc.sections, { heading: "Why act fast", level: "h2", body: "Studies show that leaks cause most water damage." }] }),
    );
    expect(byId(withSource, "research_references").status).toBe("pass");
    const comparison = runQualityChecks(input({ page: { ...input().page, templateKey: "comparison", templateInputs: { subject: "x", alternatives: [] } } }));
    expect(byId(comparison, "research_references").status).toBe("warn");
  });
});

describe("helpers", () => {
  it("detects claims and checks them against facts", () => {
    const claims = detectClaims("Serving Austin since 2004 for $89. Over 20 years of experience.", "Family-owned since 2004. Call-out fee $89.");
    expect(claims.map((c) => [c.kind, c.supported])).toEqual([
      ["price", true],
      ["founding_year", true],
      ["experience", false],
    ]);
  });

  it("doesn't mistake prices or years for phone numbers", () => {
    expect(detectClaims("Prices from $1,250.00 in 2026.", "").map((c) => c.kind)).toEqual(["price"]);
  });

  it("finds research citations", () => {
    expect(detectResearchCitations("According to a study, most leaks start small.")).toHaveLength(1);
    expect(detectResearchCitations("We study every leak carefully.")).toHaveLength(0);
  });

  it("measures overlap between texts", () => {
    const a = shingles("the quick brown fox jumps over the lazy dog every single day");
    expect(containment(a, a)).toBe(1);
    expect(containment(a, shingles("completely different words that share nothing at all here"))).toBe(0);
  });
});
