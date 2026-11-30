import { describe, expect, it } from "vitest";
import { isOnSite, pageUrlFor, resolveCanonical, validateCanonicalOverride } from "@/lib/seo/canonical";

const site = { baseUrl: "https://acme.com", domain: "acme.com" };
const self = "https://acme.com/plumbing-austin";

describe("canonical URLs", () => {
  it("uses the live URL when it's on the site, otherwise base URL + slug", () => {
    expect(pageUrlFor({ publishedUrl: "https://www.acme.com/services/plumbing-austin/", slug: "plumbing-austin" }, site)).toBe("https://www.acme.com/services/plumbing-austin/");
    expect(pageUrlFor({ publishedUrl: "https://staging.wpengine.com/plumbing-austin/", slug: "plumbing-austin" }, site)).toBe(self);
    expect(pageUrlFor({ publishedUrl: null, slug: "plumbing-austin" }, site)).toBe(self);
  });

  it("treats subdomains as on-site but not look-alike domains", () => {
    expect(isOnSite("https://shop.acme.com/x", "acme.com")).toBe(true);
    expect(isOnSite("https://notacme.com/x", "acme.com")).toBe(false);
    expect(isOnSite("https://acme.com.evil.io/x", "acme.com")).toBe(false);
  });

  it("resolves to the page itself unless the override is a different URL", () => {
    expect(resolveCanonical(self, null)).toEqual({ url: self, isSelf: true });
    expect(resolveCanonical(self, "https://www.acme.com/plumbing-austin/")).toEqual({ url: self, isSelf: true });
    expect(resolveCanonical(self, "https://acme.com/plumbing")).toEqual({ url: "https://acme.com/plumbing", isSelf: false });
  });

  it.each([
    ["", { ok: true, url: null }],
    ["  ", { ok: true, url: null }],
    [self, { ok: true, url: null }],
    ["/plumbing", { ok: true, url: "https://acme.com/plumbing" }],
    ["https://acme.com/plumbing#section", { ok: true, url: "https://acme.com/plumbing" }],
    ["https://other.com/plumbing", { ok: false }],
    ["https://acme.com/plumbing?utm=1", { ok: false }],
    ["https://user:pw@acme.com/plumbing", { ok: false }],
    ["ftp://acme.com/plumbing", { ok: false }],
    [`https://acme.com/${"a".repeat(2100)}`, { ok: false }],
  ])("validates %j", (input, expected) => {
    expect(validateCanonicalOverride(input, site, self)).toMatchObject(expected);
  });
});
