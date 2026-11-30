import { describe, expect, it } from "vitest";
import { countPhrase, entityKey, extractEntities, type EntityInput } from "@/lib/entities/extract";
import { words } from "@/lib/quality/text";

function input(overrides: Partial<EntityInput> = {}): EntityInput {
  return {
    document: {
      seoTitle: "Emergency Plumbing in Austin, TX | Acme Plumbing",
      h1: "Emergency Plumbing in Austin",
      sections: [
        {
          heading: "Fast Help For Every Emergency",
          level: "h2",
          body: "Acme Plumbing provides emergency plumbing across Austin. We install Rheem water heaters and repair Rheem tanks. Our crew also covers Round Rock and Cedar Park.",
        },
        { heading: "Drain Cleaning", level: "h2", body: "We also offer drain cleaning in Austin. Customers in Round Rock call us often." },
      ],
      faqs: [{ question: "Do you service Cedar Park?", answer: "Yes. Acme Plumbing serves Cedar Park every day." }],
    },
    website: {
      name: "Acme Plumbing",
      services: ["Emergency plumbing", "Drain cleaning", "Roof repair"],
      targetLocations: ["Austin", "Round Rock", "Dallas"],
      targetAudience: "homeowners",
    },
    page: {
      templateKey: "service-location",
      templateInputs: { service: "Emergency plumbing", location: "Austin" },
      primaryKeyword: "emergency plumber austin",
    },
    ...overrides,
  };
}

const byName = (entities: ReturnType<typeof extractEntities>, name: string) => entities.find((e) => entityKey(e.name) === entityKey(name));

describe("extractEntities", () => {
  it("takes the page's primary entities from the template inputs", () => {
    const entities = extractEntities(input());
    expect(byName(entities, "Emergency plumbing")).toMatchObject({ type: "service", role: "primary", source: "template" });
    expect(byName(entities, "Austin")).toMatchObject({ type: "place", role: "primary", source: "template" });
    expect(entities[0].role).toBe("primary");
  });

  it("counts mentions across the title, H1, body and FAQs", () => {
    const austin = byName(extractEntities(input()), "Austin")!;
    // seoTitle, h1, two section bodies
    expect(austin.mentions).toBe(4);
  });

  it("includes profile services and locations only when the page mentions them", () => {
    const entities = extractEntities(input());
    expect(byName(entities, "Drain cleaning")).toMatchObject({ type: "service", role: "secondary", source: "profile" });
    expect(byName(entities, "Round Rock")).toMatchObject({ type: "place", role: "secondary" });
    expect(byName(entities, "Roof repair")).toBeUndefined();
    expect(byName(entities, "Dallas")).toBeUndefined();
  });

  it("always includes the business as an organization", () => {
    expect(byName(extractEntities(input()), "Acme Plumbing")).toMatchObject({ type: "organization", source: "profile" });
  });

  it("doesn't add the primary keyword as a topic when other entities already cover its words", () => {
    const entities = extractEntities(input({ page: { ...input().page, primaryKeyword: "emergency plumbing austin" } }));
    expect(entities.some((e) => e.source === "keyword")).toBe(false);
    const other = extractEntities(input({ page: { ...input().page, primaryKeyword: "burst pipe repair" } }));
    expect(byName(other, "burst pipe repair")).toMatchObject({ type: "topic", role: "primary", source: "keyword" });
  });

  it("discovers repeated names the page uses mid-sentence", () => {
    const entities = extractEntities(input());
    expect(byName(entities, "Rheem")).toMatchObject({ type: "other", role: "mention", source: "text", mentions: 2 });
    // Already known from the profile, so not duplicated as a text entity.
    expect(entities.filter((e) => entityKey(e.name) === "round rock")).toHaveLength(1);
    // Cedar Park appears twice, once mid-sentence.
    expect(byName(entities, "Cedar Park")).toMatchObject({ source: "text" });
  });

  it("ignores words that are only capitalised at the start of a sentence or in headings", () => {
    const entities = extractEntities(input());
    expect(byName(entities, "Customers")).toBeUndefined();
    expect(byName(entities, "Fast Help For Every Emergency")).toBeUndefined();
    expect(byName(entities, "Yes")).toBeUndefined();
  });

  it("handles comparison and use-case templates", () => {
    const comparison = extractEntities(
      input({ page: { templateKey: "comparison", templateInputs: { subject: "Tankless heaters", alternatives: ["Tank heaters"], criteria: ["cost", "lifespan"] }, primaryKeyword: null } }),
    );
    expect(byName(comparison, "Tankless heaters")).toMatchObject({ type: "product", role: "primary" });
    expect(byName(comparison, "Tank heaters")).toMatchObject({ type: "product", role: "secondary" });
    // Criteria only count when mentioned.
    expect(byName(comparison, "lifespan")).toBeUndefined();

    const useCase = extractEntities(
      input({ page: { templateKey: "use-case", templateInputs: { useCase: "Landlords", solution: "Emergency plumbing", persona: "Property managers" }, primaryKeyword: null } }),
    );
    expect(byName(useCase, "Landlords")).toMatchObject({ type: "topic", role: "primary" });
    expect(byName(useCase, "Property managers")).toMatchObject({ type: "audience", role: "secondary" });
  });

  it("is deterministic", () => {
    expect(extractEntities(input())).toEqual(extractEntities(input()));
  });
});

describe("countPhrase", () => {
  it("counts non-overlapping word-sequence matches", () => {
    expect(countPhrase(words("Round Rock, round rock and ROUND ROCK!"), words("round rock"))).toBe(3);
    expect(countPhrase(words("aaa aaa aaa"), words("aaa aaa"))).toBe(1);
    expect(countPhrase(words("anything"), [])).toBe(0);
  });
});
