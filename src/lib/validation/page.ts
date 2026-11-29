import { z } from "zod";

/**
 * Validation for page edits. Hard limits only; SEO guidance (ideal title
 * length etc.) is shown as live hints in the editor, not enforced.
 */

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} can't be empty`)
    .max(max, `${label} must be ${max} characters or fewer`);

export const pageDocumentSchema = z.object({
  seoTitle: text("SEO title", 120),
  metaDescription: text("Meta description", 320),
  slug: z
    .string()
    .trim()
    .min(1, "URL slug can't be empty")
    .max(100, "URL slug must be 100 characters or fewer")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens only, e.g. emergency-plumbing-austin"),
  h1: text("H1", 200),
  sections: z
    .array(
      z.object({
        heading: text("Section heading", 200),
        level: z.enum(["h2", "h3"]),
        body: text("Section content", 20_000),
      }),
    )
    .min(1, "Add at least one section")
    .max(50, "A page can have at most 50 sections"),
  faqs: z
    .array(z.object({ question: text("Question", 300), answer: text("Answer", 3_000) }))
    .max(30, "A page can have at most 30 FAQs")
    .default([]),
});

export type PageDocumentInput = z.input<typeof pageDocumentSchema>;

export const savePageSchema = z.object({
  /** The version the editor started from. Saving fails if a newer one exists. */
  baseVersionId: z.uuid("Missing base version"),
  document: pageDocumentSchema,
  changeSummary: z.string().trim().max(300, "Keep the summary under 300 characters").nullish().transform((v) => v || null),
});

/** For actions that apply to the version the user is looking at. */
export const versionActionSchema = z.object({
  versionId: z.uuid("Missing version"),
});

export const requestChangesSchema = versionActionSchema.extend({
  note: z.string().trim().min(1, "Explain what needs to change").max(2000, "Keep the note under 2,000 characters"),
});
