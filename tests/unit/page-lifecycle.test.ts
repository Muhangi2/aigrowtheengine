import { describe, expect, it } from "vitest";
import type { PageStatus } from "@/generated/prisma/enums";
import {
  buildFaqJsonLd,
  documentToMarkdown,
  documentsEqual,
  findPlaceholders,
  type PageDocument,
} from "@/lib/pages/document";
import { PAGE_TRANSITIONS, canTransitionPage, isPageBusy, isPageEditable, nextStatus } from "@/lib/pages/lifecycle";
import { pageDocumentSchema } from "@/lib/validation/page";

const ALL: PageStatus[] = ["DRAFT", "GENERATING", "REVIEW_REQUIRED", "APPROVED", "PUBLISHING", "PUBLISHED", "FAILED"];

describe("page lifecycle", () => {
  it("covers every status", () => {
    expect(Object.keys(PAGE_TRANSITIONS).sort()).toEqual([...ALL].sort());
  });

  it("follows the review path: draft → review → approved → publishing → published", () => {
    expect(nextStatus("DRAFT", "submit")).toBe("REVIEW_REQUIRED");
    expect(nextStatus("REVIEW_REQUIRED", "approve")).toBe("APPROVED");
    expect(nextStatus("APPROVED", "start_publishing")).toBe("PUBLISHING");
    expect(nextStatus("PUBLISHING", "finish_publishing")).toBe("PUBLISHED");
  });

  it("can't skip review", () => {
    expect(canTransitionPage("DRAFT", "approve")).toBe(false);
    expect(canTransitionPage("DRAFT", "start_publishing")).toBe(false);
    expect(canTransitionPage("REVIEW_REQUIRED", "start_publishing")).toBe(false);
  });

  it("sends a page back to draft when changes are requested or it's edited", () => {
    expect(nextStatus("REVIEW_REQUIRED", "request_changes")).toBe("DRAFT");
    for (const status of ["REVIEW_REQUIRED", "APPROVED", "PUBLISHED", "FAILED"] as const) {
      expect(nextStatus(status, "edit")).toBe("DRAFT");
    }
  });

  it("locks pages while a background job owns them", () => {
    for (const status of ["GENERATING", "PUBLISHING"] as const) {
      expect(isPageBusy(status)).toBe(true);
      expect(isPageEditable(status)).toBe(false);
      expect(canTransitionPage(status, "submit")).toBe(false);
      expect(canTransitionPage(status, "approve")).toBe(false);
      expect(canTransitionPage(status, "start_generation")).toBe(false);
    }
  });

  it("only lets background jobs move pages out of GENERATING and PUBLISHING", () => {
    expect(Object.keys(PAGE_TRANSITIONS.GENERATING).sort()).toEqual(["fail_generation", "finish_generation"]);
    expect(Object.keys(PAGE_TRANSITIONS.PUBLISHING).sort()).toEqual(["fail_publishing", "finish_draft_sync", "finish_publishing"]);
    // A WordPress draft isn't live: the page stays approved.
    expect(nextStatus("PUBLISHING", "finish_draft_sync")).toBe("APPROVED");
    expect(nextStatus("PUBLISHING", "finish_publishing")).toBe("PUBLISHED");
    expect(nextStatus("GENERATING", "finish_generation")).toBe("DRAFT");
    expect(nextStatus("GENERATING", "fail_generation")).toBe("FAILED");
  });

  it("lets failed pages recover by editing, regenerating or retrying", () => {
    expect(nextStatus("FAILED", "edit")).toBe("DRAFT");
    expect(nextStatus("FAILED", "start_generation")).toBe("GENERATING");
    expect(nextStatus("FAILED", "start_publishing")).toBe("PUBLISHING");
  });
});

const doc: PageDocument = {
  seoTitle: "Emergency Plumbing in Austin",
  metaDescription: "Fast local plumbers.",
  slug: "emergency-plumbing-austin",
  h1: "Emergency Plumbing in Austin",
  sections: [{ heading: "Pricing", level: "h2", body: "Call-out fee: [ADD: call-out fee]." }],
  faqs: [{ question: "Do you work weekends?", answer: "Yes." }],
};

describe("page document helpers", () => {
  it("finds [ADD: …] placeholders anywhere in the page", () => {
    expect(findPlaceholders(doc)).toEqual(["[ADD: call-out fee]"]);
    expect(findPlaceholders({ ...doc, sections: [{ heading: "Pricing", level: "h2", body: "From $89." }] })).toEqual([]);
  });

  it("builds FAQPage JSON-LD that matches the FAQs", () => {
    expect(buildFaqJsonLd(doc.faqs)).toEqual({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [{ "@type": "Question", name: "Do you work weekends?", acceptedAnswer: { "@type": "Answer", text: "Yes." } }],
    });
    expect(buildFaqJsonLd([])).toBeNull();
  });

  it("compares documents ignoring surrounding whitespace", () => {
    expect(documentsEqual(doc, { ...doc, h1: `  ${doc.h1} ` })).toBe(true);
    expect(documentsEqual(doc, { ...doc, h1: "Different" })).toBe(false);
  });

  it("renders Markdown in reading order", () => {
    expect(documentToMarkdown(doc)).toBe(
      "# Emergency Plumbing in Austin\n\n## Pricing\n\nCall-out fee: [ADD: call-out fee].\n\n## Frequently asked questions\n\n### Do you work weekends?\n\nYes.\n",
    );
  });
});

describe("pageDocumentSchema", () => {
  it("accepts a valid document", () => {
    expect(pageDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it.each([
    [{ seoTitle: "  " }, "seoTitle"],
    [{ slug: "Not A Slug" }, "slug"],
    [{ slug: "double--hyphen" }, "slug"],
    [{ sections: [] }, "sections"],
    [{ sections: [{ heading: "", level: "h2", body: "x" }] }, "sections.0.heading"],
    [{ faqs: [{ question: "Q?", answer: "" }] }, "faqs.0.answer"],
    [{ metaDescription: "x".repeat(321) }, "metaDescription"],
  ])("rejects %j at %s", (override, path) => {
    const result = pageDocumentSchema.safeParse({ ...doc, ...override });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((i) => i.path.join("."))).toContain(path);
  });
});
