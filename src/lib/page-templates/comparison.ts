import { z } from "zod";
import { slugify } from "@/lib/slug";
import { normalizeForIdentity, requiredText, templateList } from "./helpers";
import type { PageTemplateDefinition } from "./types";

const inputSchema = z.object({
  subject: requiredText("Subject", 100),
  alternatives: templateList("alternative", { min: 1, max: 5, maxLength: 100 }),
  criteria: templateList("criterion", { min: 0, max: 10, maxLength: 100 }),
});

export const comparisonTemplate: PageTemplateDefinition<z.output<typeof inputSchema>> = {
  key: "comparison",
  version: 1,
  name: "Comparison",
  description: "Compares an offering with alternatives to help people choose.",
  example: "Invisalign vs braces",
  defaultIntent: "COMMERCIAL",
  fields: [
    {
      key: "subject",
      label: "Subject",
      type: "text",
      required: true,
      maxLength: 100,
      placeholder: "Invisalign",
      hint: "Usually the business's own product or service.",
    },
    {
      key: "alternatives",
      label: "Compared with",
      type: "list",
      required: true,
      maxItems: 5,
      maxLength: 100,
      placeholder: "Traditional braces",
      hint: "One to five alternatives.",
    },
    {
      key: "criteria",
      label: "Comparison criteria",
      type: "list",
      required: false,
      maxItems: 10,
      maxLength: 100,
      placeholder: "Cost",
      hint: "What readers care about when choosing.",
    },
  ],
  inputSchema,
  title: ({ subject, alternatives }) => [subject, ...alternatives].join(" vs "),
  slug: ({ subject, alternatives }) => slugify([subject, ...alternatives].join(" vs "), 80),
  // Order-independent: "A vs B" and "B vs A" are the same page.
  identity: ({ subject, alternatives }) => [subject, ...alternatives].map(normalizeForIdentity).sort().join("|"),
  informationNeeded: [
    "Honest strengths and weaknesses of each option",
    "Pricing for each option",
    "Who each option is best for",
    "Sources for any claims about competitors",
    "The recommendation, and when it changes",
  ],
  sections: [
    { heading: "Quick verdict", purpose: "Summarise who should pick which option." },
    { heading: "Side-by-side comparison", purpose: "A table of the criteria." },
    { heading: "Detailed comparison", purpose: "One section per criterion." },
    { heading: "Who each option is for", purpose: "Match options to situations." },
    { heading: "FAQs", purpose: "Common decision questions." },
    { heading: "Call to action", purpose: "Next step for readers who choose the business's option." },
  ],
};
