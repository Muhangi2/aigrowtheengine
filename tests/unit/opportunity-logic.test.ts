import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { computeOpportunityScore } from "@/lib/opportunities/scoring";
import { canTransition, isEditableStatus, STATUS_TRANSITIONS } from "@/lib/opportunities/status";
import { toFieldErrors } from "@/lib/validation/common";
import { combinationInputSchema, opportunityInputSchema } from "@/lib/validation/opportunity";

describe("computeOpportunityScore", () => {
  it("is 0 with no keywords", () => {
    expect(computeOpportunityScore([])).toBe(0);
  });

  it("rewards volume (log scale) and ease", () => {
    expect(computeOpportunityScore([{ searchVolume: 10_000, difficulty: 0 }])).toBe(100);
    expect(computeOpportunityScore([{ searchVolume: 10_000, difficulty: 100 }])).toBe(60);
    expect(computeOpportunityScore([{ searchVolume: 0, difficulty: 50 }])).toBe(20);
    expect(computeOpportunityScore([{ searchVolume: 1000, difficulty: 50 }])).toBe(65);
  });

  it("assumes medium ease when difficulty is unknown and sums volume across keywords", () => {
    const a = computeOpportunityScore([{ searchVolume: 500, difficulty: null }, { searchVolume: 500, difficulty: null }]);
    expect(a).toBe(computeOpportunityScore([{ searchVolume: 1000, difficulty: null }]));
    expect(a).toBe(65);
  });

  it("caps very high volume", () => {
    expect(computeOpportunityScore([{ searchVolume: 10_000_000, difficulty: 0 }])).toBe(100);
  });
});

describe("status transitions", () => {
  it("follows the main path", () => {
    expect(canTransition("OPEN", "ACCEPTED")).toBe(true);
    expect(canTransition("ACCEPTED", "IN_PROGRESS")).toBe(true);
    expect(canTransition("IN_PROGRESS", "COMPLETED")).toBe(true);
  });

  it("blocks skipping steps and invalid moves", () => {
    expect(canTransition("OPEN", "COMPLETED")).toBe(false);
    expect(canTransition("OPEN", "IN_PROGRESS")).toBe(false);
    expect(canTransition("DISMISSED", "COMPLETED")).toBe(false);
  });

  it("allows reopening completed and dismissed work", () => {
    expect(canTransition("COMPLETED", "IN_PROGRESS")).toBe(true);
    expect(canTransition("DISMISSED", "OPEN")).toBe(true);
  });

  it("never lists a status as a transition to itself", () => {
    for (const [from, to] of Object.entries(STATUS_TRANSITIONS)) expect(to).not.toContain(from);
  });

  it("locks completed opportunities for editing", () => {
    expect(isEditableStatus("COMPLETED")).toBe(false);
    expect(isEditableStatus("IN_PROGRESS")).toBe(true);
  });
});

describe("opportunityInputSchema", () => {
  const base = {
    templateKey: "service-location",
    templateInputs: { service: "Plumbing", location: "Austin" },
    intent: "TRANSACTIONAL",
  };

  it("validates template inputs with the template's own rules and reports them per field", () => {
    const result = opportunityInputSchema.safeParse({ ...base, templateInputs: { service: "Plumbing" } });
    expect(result.success).toBe(false);
    if (!result.success) expect(toFieldErrors(result.error)).toEqual({ "templateInputs.location": "Location is required" });
  });

  it("rejects unknown templates", () => {
    const result = opportunityInputSchema.safeParse({ ...base, templateKey: "blog-post" });
    expect(result.success).toBe(false);
    if (!result.success) expect(toFieldErrors(result.error)).toHaveProperty("templateKey");
  });

  it("defaults the primary keyword to the first grouped one and de-duplicates", () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const parsed = opportunityInputSchema.parse({ ...base, keywordIds: [a, b, a] });
    expect(parsed.keywordIds).toEqual([a, b]);
    expect(parsed.primaryKeywordId).toBe(a);
  });

  it("requires the primary keyword to be one of the grouped keywords", () => {
    const result = opportunityInputSchema.safeParse({ ...base, keywordIds: [randomUUID()], primaryKeywordId: randomUUID() });
    expect(result.success).toBe(false);
    if (!result.success) expect(toFieldErrors(result.error)).toHaveProperty("primaryKeywordId");
  });

  it("strips unknown fields like organizationId and websiteId", () => {
    const parsed = opportunityInputSchema.parse({ ...base, organizationId: "x", websiteId: "y" });
    expect(parsed).not.toHaveProperty("organizationId");
    expect(parsed).not.toHaveProperty("websiteId");
  });
});

describe("combinationInputSchema", () => {
  it("needs at least one of each", () => {
    expect(combinationInputSchema.safeParse({ services: ["a"], locations: [] }).success).toBe(false);
  });

  it("limits a batch to 200 pages", () => {
    const many = Array.from({ length: 15 }, (_, i) => `x${i}`);
    const result = combinationInputSchema.safeParse({ services: many, locations: many });
    expect(result.success).toBe(false);
    if (!result.success) expect(toFieldErrors(result.error).form).toMatch(/200/);
  });
});
