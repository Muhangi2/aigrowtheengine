import { describe, expect, it } from "vitest";
import { diagnoseInspection, indexStateFromVerdict, urlInProperty, type InspectionFacts } from "@/lib/indexing/diagnose";

const url = "https://acme.com/plumbing-austin/";
const self = { selfUrl: url, canonicalUrl: url };

function facts(overrides: Partial<InspectionFacts> = {}): InspectionFacts {
  return {
    state: "INDEXED",
    coverageState: "Submitted and indexed",
    indexingState: "INDEXING_ALLOWED",
    robotsTxtState: "ALLOWED",
    pageFetchState: "SUCCESSFUL",
    googleCanonical: url,
    userCanonical: url,
    sitemaps: ["https://acme.com/sitemap_index.xml"],
    lastCrawlTime: "2026-11-20T10:00:00Z",
    ...overrides,
  };
}
const codes = (f: InspectionFacts, expected = self) => diagnoseInspection(f, expected).map((i) => `${i.severity}:${i.code}`);

describe("indexStateFromVerdict", () => {
  it.each([
    ["PASS", "INDEXED"],
    ["PARTIAL", "INDEXED_WITH_ISSUES"],
    ["NEUTRAL", "NOT_INDEXED"],
    ["FAIL", "BLOCKED"],
    ["VERDICT_UNSPECIFIED", "UNKNOWN"],
    [undefined, "UNKNOWN"],
  ])("%s → %s", (verdict, state) => {
    expect(indexStateFromVerdict(verdict)).toBe(state);
  });
});

describe("diagnoseInspection", () => {
  it("finds nothing wrong with a healthy indexed page (trailing slashes don't matter)", () => {
    expect(codes(facts(), { selfUrl: "https://acme.com/plumbing-austin", canonicalUrl: "https://acme.com/plumbing-austin" })).toEqual([]);
  });

  it("reports explicit blockers as failures", () => {
    expect(codes(facts({ state: "BLOCKED", indexingState: "BLOCKED_BY_META_TAG" }))).toContain("fail:noindex_meta");
    expect(codes(facts({ state: "BLOCKED", indexingState: "BLOCKED_BY_HTTP_HEADER" }))).toContain("fail:noindex_header");
    expect(codes(facts({ state: "BLOCKED", robotsTxtState: "DISALLOWED" }))).toContain("fail:robots_txt");
    const notFound = diagnoseInspection(facts({ state: "BLOCKED", pageFetchState: "NOT_FOUND" }), self);
    expect(notFound[0]).toMatchObject({ severity: "fail", code: "fetch_error", message: expect.stringContaining("404") });
  });

  it("doesn't repeat the coverage state when a specific blocker explains it", () => {
    expect(codes(facts({ state: "BLOCKED", indexingState: "BLOCKED_BY_META_TAG" }))).not.toContain("fail:not_indexed");
  });

  it("suggests fixes based on Google's coverage state", () => {
    const [discovered] = diagnoseInspection(facts({ state: "NOT_INDEXED", coverageState: "Discovered - currently not indexed", googleCanonical: null }), self);
    expect(discovered).toMatchObject({ severity: "warn", code: "not_indexed", suggestion: expect.stringContaining("hasn't crawled") });
    const [crawled] = diagnoseInspection(facts({ state: "NOT_INDEXED", coverageState: "Crawled - currently not indexed", googleCanonical: null }), self);
    expect(crawled.suggestion).toMatch(/thin or similar/);
  });

  it("expects pages that defer to another canonical to stay out of the index", () => {
    const deferring = { selfUrl: url, canonicalUrl: "https://acme.com/plumbing/" };
    const issues = diagnoseInspection(
      facts({ state: "NOT_INDEXED", coverageState: "Alternate page with proper canonical tag", googleCanonical: "https://acme.com/plumbing/", userCanonical: "https://acme.com/plumbing/", sitemaps: [] }),
      deferring,
    );
    expect(issues).toEqual([expect.objectContaining({ severity: "info", code: "canonical_elsewhere" })]);
  });

  it("flags canonicals that differ from ours", () => {
    expect(codes(facts({ userCanonical: "https://acme.com/old/" }))).toContain("warn:declared_canonical_mismatch");
    expect(codes(facts({ googleCanonical: "https://acme.com/other/" }))).toContain("warn:google_canonical_mismatch");
  });

  it("only warns about a missing sitemap when the page isn't indexed", () => {
    expect(codes(facts({ sitemaps: [] }))).toEqual(["info:no_sitemap"]);
    expect(codes(facts({ state: "NOT_INDEXED", coverageState: "URL is unknown to Google", googleCanonical: null, sitemaps: [] }))).toContain("warn:no_sitemap");
  });

  it("reports failed inspections without guessing", () => {
    expect(diagnoseInspection(facts({ state: "UNKNOWN", error: "Invalid URL" }), self)).toEqual([expect.objectContaining({ code: "inspection_failed", message: expect.stringContaining("Invalid URL") })]);
  });
});

describe("urlInProperty", () => {
  it("matches domain properties, including subdomains", () => {
    expect(urlInProperty("https://www.acme.com/x", "sc-domain:acme.com")).toBe(true);
    expect(urlInProperty("https://notacme.com/x", "sc-domain:acme.com")).toBe(false);
  });

  it("matches URL-prefix properties by prefix", () => {
    expect(urlInProperty("https://acme.com/blog/x", "https://acme.com/")).toBe(true);
    expect(urlInProperty("http://acme.com/x", "https://acme.com/")).toBe(false);
    expect(urlInProperty("https://www.acme.com/x", "https://acme.com/")).toBe(false);
  });
});
