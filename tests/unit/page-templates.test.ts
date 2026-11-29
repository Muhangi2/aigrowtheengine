import { describe, expect, it } from "vitest";
import {
  PAGE_TEMPLATES,
  comparisonTemplate,
  emptyTemplateInputs,
  getPageTemplate,
  serviceLocationTemplate,
  useCaseTemplate,
} from "@/lib/page-templates";

describe("template registry", () => {
  it("ships the three initial page types", () => {
    expect(PAGE_TEMPLATES.map((t) => t.name)).toEqual(["Service + Location", "Use Case", "Comparison"]);
  });

  it("has unique, URL-safe keys", () => {
    const keys = PAGE_TEMPLATES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  // Guards future templates: the form is driven by `fields`, validation by `inputSchema`.
  for (const template of PAGE_TEMPLATES) {
    describe(template.name, () => {
      it("declares fields that its schema accepts, and requires the required ones", () => {
        const empty = template.inputSchema.safeParse(emptyTemplateInputs(template));
        const required = template.fields.filter((f) => f.required).map((f) => f.key);
        if (required.length) {
          expect(empty.success).toBe(false);
          if (!empty.success) {
            const failing = new Set(empty.error.issues.map((i) => String(i.path[0])));
            for (const key of required) expect(failing).toContain(key);
          }
        }
      });

      it("has a default checklist, an outline and a version", () => {
        expect(template.informationNeeded.length).toBeGreaterThan(0);
        expect(template.sections.length).toBeGreaterThan(0);
        expect(template.version).toBeGreaterThanOrEqual(1);
      });

      it("is retrievable by key", () => {
        expect(getPageTemplate(template.key)?.name).toBe(template.name);
      });
    });
  }

  it("returns undefined for unknown keys", () => {
    expect(getPageTemplate("nope")).toBeUndefined();
  });
});

describe("Service + Location", () => {
  const inputs = serviceLocationTemplate.inputSchema.parse({ service: "  Emergency   plumbing ", location: "Austin, TX" });

  it("normalises whitespace and builds title and slug", () => {
    expect(inputs).toEqual({ service: "Emergency plumbing", location: "Austin, TX" });
    expect(serviceLocationTemplate.title(inputs)).toBe("Emergency plumbing in Austin, TX");
    expect(serviceLocationTemplate.slug(inputs)).toBe("emergency-plumbing-austin-tx");
  });

  it("treats case and punctuation differences as the same page", () => {
    const other = serviceLocationTemplate.inputSchema.parse({ service: "emergency PLUMBING", location: "austin tx" });
    expect(serviceLocationTemplate.identity(other)).toBe(serviceLocationTemplate.identity(inputs));
  });

  it("requires both service and location", () => {
    const result = serviceLocationTemplate.inputSchema.safeParse({ service: "Plumbing", location: " " });
    expect(result.success).toBe(false);
  });
});

describe("Use Case", () => {
  it("titles with and without a persona", () => {
    const withPersona = useCaseTemplate.inputSchema.parse({ useCase: "tracking hours", solution: "Timely", persona: "Freelancers" });
    const without = useCaseTemplate.inputSchema.parse({ useCase: "tracking hours", solution: "Timely" });
    expect(useCaseTemplate.title(withPersona)).toBe("Timely for Freelancers: tracking hours");
    expect(useCaseTemplate.title(without)).toBe("Timely for tracking hours");
    expect(useCaseTemplate.identity(withPersona)).not.toBe(useCaseTemplate.identity(without));
  });
});

describe("Comparison", () => {
  it("needs at least one alternative and at most five", () => {
    expect(comparisonTemplate.inputSchema.safeParse({ subject: "A", alternatives: [] }).success).toBe(false);
    expect(
      comparisonTemplate.inputSchema.safeParse({ subject: "A", alternatives: ["1", "2", "3", "4", "5", "6"] }).success,
    ).toBe(false);
  });

  it("titles 'A vs B' and treats 'B vs A' as the same page", () => {
    const ab = comparisonTemplate.inputSchema.parse({ subject: "Invisalign", alternatives: ["Braces"] });
    const ba = comparisonTemplate.inputSchema.parse({ subject: "Braces", alternatives: ["Invisalign"] });
    expect(comparisonTemplate.title(ab)).toBe("Invisalign vs Braces");
    expect(comparisonTemplate.slug(ab)).toBe("invisalign-vs-braces");
    expect(comparisonTemplate.identity(ab)).toBe(comparisonTemplate.identity(ba));
  });

  it("de-duplicates alternatives", () => {
    const parsed = comparisonTemplate.inputSchema.parse({ subject: "A", alternatives: ["B", "b", " B "] });
    expect(parsed.alternatives).toEqual(["B"]);
  });
});
