import { z } from "zod";
import { slugify } from "@/lib/slug";
import { normalizeForIdentity, optionalTemplateText, requiredText } from "./helpers";
import type { PageTemplateDefinition } from "./types";

const inputSchema = z.object({
  useCase: requiredText("Use case", 120),
  solution: requiredText("Product or service", 100),
  persona: optionalTemplateText("Persona", 100),
});

export const useCaseTemplate: PageTemplateDefinition<z.output<typeof inputSchema>> = {
  key: "use-case",
  version: 1,
  name: "Use Case",
  description: "Shows how a product or service solves a specific problem for a specific kind of customer.",
  example: "Accounting software for freelance designers",
  defaultIntent: "COMMERCIAL",
  fields: [
    {
      key: "useCase",
      label: "Use case",
      type: "text",
      required: true,
      maxLength: 120,
      placeholder: "Tracking billable hours",
      hint: "The job, problem or situation.",
    },
    {
      key: "solution",
      label: "Product or service",
      type: "text",
      required: true,
      maxLength: 100,
      placeholder: "Time-tracking app",
    },
    {
      key: "persona",
      label: "Persona",
      type: "text",
      required: false,
      maxLength: 100,
      placeholder: "Freelance designers",
      hint: "Who has this need, if it's a specific group.",
    },
  ],
  inputSchema,
  title: ({ useCase, solution, persona }) =>
    persona ? `${solution} for ${persona}: ${useCase}` : `${solution} for ${useCase}`,
  slug: ({ useCase, solution, persona }) => slugify([solution, "for", persona || useCase].join(" "), 80),
  identity: ({ useCase, solution, persona }) =>
    [useCase, solution, persona].map(normalizeForIdentity).join("|"),
  informationNeeded: [
    "The problem in the customer's own words",
    "How the product or service solves it, step by step",
    "Key features or capabilities that matter for this use case",
    "Results or metrics from real customers",
    "Customer quote or case study",
    "Pricing or plan that fits this use case",
  ],
  sections: [
    { heading: "The problem", purpose: "Describe the situation and its cost, from the persona's point of view." },
    { heading: "How it works", purpose: "Walk through how the solution handles this use case." },
    { heading: "Key benefits", purpose: "Outcomes, not features." },
    { heading: "Proof", purpose: "Case study, testimonial or data." },
    { heading: "FAQs", purpose: "Objections and practical questions." },
    { heading: "Call to action", purpose: "Next step: trial, demo or contact." },
  ],
};
