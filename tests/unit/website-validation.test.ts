import { describe, expect, it } from "vitest";
import { parseWebsiteUrl, toFieldErrors, websiteInputSchema, workspaceInputSchema } from "@/lib/validation/website";

describe("parseWebsiteUrl", () => {
  it.each([
    ["example.com", "https://example.com", "example.com"],
    ["  Example.COM  ", "https://example.com", "example.com"],
    ["www.example.com", "https://www.example.com", "example.com"],
    ["https://www.example.com/", "https://www.example.com", "example.com"],
    ["http://example.com", "http://example.com", "example.com"],
    ["https://example.com/blog/?utm=x#top", "https://example.com/blog", "example.com"],
    ["shop.example.co.uk", "https://shop.example.co.uk", "shop.example.co.uk"],
    ["example.com:8443", "https://example.com:8443", "example.com"],
    ["münchen.de", "https://xn--mnchen-3ya.de", "xn--mnchen-3ya.de"],
  ])("parses %s", (input, baseUrl, domain) => {
    expect(parseWebsiteUrl(input)).toEqual({ baseUrl, domain });
  });

  it.each([
    "",
    "   ",
    "not a url",
    "localhost",
    "http://localhost:3000",
    "192.168.1.1",
    "https://10.0.0.1",
    "ftp://example.com",
    "javascript:alert(1)",
    "https://user:pass@example.com",
    "example",
    "-bad-.com",
  ])("rejects %j", (input) => {
    expect(parseWebsiteUrl(input)).toBeNull();
  });
});

const valid = {
  name: "Northwind Dental",
  url: "northwind.com",
  platform: "WORDPRESS",
  language: "en",
  country: "us",
};

describe("websiteInputSchema", () => {
  it("accepts the minimum required fields and fills defaults", () => {
    const parsed = websiteInputSchema.parse(valid);
    expect(parsed).toMatchObject({
      url: { baseUrl: "https://northwind.com", domain: "northwind.com" },
      industry: null,
      brandVoice: null,
      services: [],
      targetLocations: [],
    });
  });

  it("turns blank optional text into null", () => {
    const parsed = websiteInputSchema.parse({ ...valid, industry: "   ", businessDescription: "" });
    expect(parsed.industry).toBeNull();
    expect(parsed.businessDescription).toBeNull();
  });

  it("cleans list fields: trims, collapses spaces, drops blanks and duplicates", () => {
    const parsed = websiteInputSchema.parse({
      ...valid,
      services: [" Teeth  whitening ", "teeth whitening", "", "Implants"],
    });
    expect(parsed.services).toEqual(["Teeth whitening", "Implants"]);
  });

  it("strips fields that aren't part of the form, such as organizationId", () => {
    const parsed = websiteInputSchema.parse({ ...valid, organizationId: "x", clientWorkspaceId: "y" });
    expect(parsed).not.toHaveProperty("organizationId");
    expect(parsed).not.toHaveProperty("clientWorkspaceId");
  });

  it.each([
    [{ name: "A" }, "name"],
    [{ url: "localhost" }, "url"],
    [{ platform: "DRUPAL" }, "platform"],
    [{ language: "xx" }, "language"],
    [{ country: "zz" }, "country"],
    [{ industry: "x".repeat(101) }, "industry"],
    [{ brandVoice: "x".repeat(1001) }, "brandVoice"],
    [{ services: Array.from({ length: 31 }, (_, i) => `s${i}`) }, "services"],
    [{ targetLocations: ["x".repeat(101)] }, "targetLocations"],
  ])("reports %j as an error on %s", (override, field) => {
    const result = websiteInputSchema.safeParse({ ...valid, ...override });
    expect(result.success).toBe(false);
    if (!result.success) expect(Object.keys(toFieldErrors(result.error))).toContain(field);
  });

  it("gives one readable message per field", () => {
    const result = websiteInputSchema.safeParse({ name: "", url: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = toFieldErrors(result.error);
      expect(errors.url).toBe("Enter the website address");
      expect(errors.name).toBe("Name must be at least 2 characters");
    }
  });
});

describe("workspaceInputSchema", () => {
  it("trims the name and nulls an empty description", () => {
    expect(workspaceInputSchema.parse({ name: "  Acme  ", description: "" })).toEqual({ name: "Acme", description: null });
  });

  it("rejects names that are too short or long", () => {
    expect(workspaceInputSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(workspaceInputSchema.safeParse({ name: "x".repeat(101) }).success).toBe(false);
  });
});
