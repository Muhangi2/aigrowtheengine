import { z } from "zod";

/** Normalises text for identity comparisons: lower-case, single spaces, no punctuation. */
export function normalizeForIdentity(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export const requiredText = (label: string, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`)
    .transform((v) => v.replace(/\s+/g, " "));

export const optionalTemplateText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .default("")
    .transform((v) => v.replace(/\s+/g, " "));

export const templateList = (label: string, { min, max, maxLength }: { min: number; max: number; maxLength: number }) =>
  z
    .array(z.string().trim().max(maxLength, `Each item must be ${maxLength} characters or fewer`))
    .default([])
    .transform((items) => {
      const seen = new Set<string>();
      return items
        .map((i) => i.replace(/\s+/g, " "))
        .filter((i) => i && !seen.has(i.toLowerCase()) && seen.add(i.toLowerCase()));
    })
    .refine((items) => items.length >= min, min === 1 ? `Add at least one ${label}` : `Add at least ${min} ${label}s`)
    .refine((items) => items.length <= max, `Add at most ${max} ${label}s`);
