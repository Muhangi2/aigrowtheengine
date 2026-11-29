import { z } from "zod";

/** Shared Zod building blocks for form inputs. */

/** Optional free text: trimmed, empty → null, length-limited. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .nullish()
    .transform((value) => value || null);

/** A list of short labels: trimmed, blanks dropped, case-insensitive duplicates removed. */
export const labelList = (noun: string, maxItems = 30, maxLength = 100) =>
  z
    .array(z.string().trim().max(maxLength, `Each ${noun} must be ${maxLength} characters or fewer`))
    .default([])
    .transform((items) => {
      const seen = new Set<string>();
      return items
        .map((item) => item.replace(/\s+/g, " "))
        .filter((item) => {
          const key = item.toLowerCase();
          if (!item || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
    })
    .refine((items) => items.length <= maxItems, `Add at most ${maxItems} ${noun}s`);

/**
 * Flattens Zod issues to one message per field, for forms. Top-level fields
 * use their name ("title"); nested objects use a dotted path
 * ("templateInputs.service"); list items report on the list ("services").
 */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const [first, second] = issue.path;
    const key =
      first === undefined ? "form" : typeof second === "string" ? `${String(first)}.${second}` : String(first);
    fieldErrors[key] ??= issue.message;
  }
  return fieldErrors;
}
