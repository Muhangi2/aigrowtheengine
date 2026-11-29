import { z } from "zod";
import { SearchIntent } from "@/generated/prisma/enums";
import { COUNTRIES, LANGUAGES } from "@/config/website-options";

const countryCodes = COUNTRIES.map((c) => c.code) as [string, ...string[]];
const languageCodes = LANGUAGES.map((l) => l.code) as [string, ...string[]];

/** Empty string or null → null; otherwise a number in range. Accepts numeric strings. */
const optionalNumber = (label: string, { min, max, integer }: { min: number; max: number; integer?: boolean }) =>
  z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? null : value),
    z.coerce
      .number({ error: `${label} must be a number` })
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`)
      .refine((n) => !integer || Number.isInteger(n), `${label} must be a whole number`)
      .nullable(),
  );

export const keywordInputSchema = z.object({
  term: z
    .string()
    .trim()
    .min(1, "Enter a keyword")
    .max(200, "Keywords must be 200 characters or fewer")
    .transform((v) => v.replace(/\s+/g, " ")),
  intent: z
    .preprocess((v) => (v === "" ? null : v), z.enum(SearchIntent, { error: "Unknown search intent" }).nullish())
    .transform((v) => v ?? null),
  searchVolume: optionalNumber("Search volume", { min: 0, max: 1_000_000_000, integer: true }),
  difficulty: optionalNumber("Difficulty", { min: 0, max: 100, integer: true }),
  cpc: optionalNumber("CPC", { min: 0, max: 10_000 }),
  /** Defaults to the website's market when omitted. */
  country: z.enum(countryCodes, { error: "Unknown country code" }).optional(),
  language: z.enum(languageCodes, { error: "Unknown language code" }).optional(),
});

export type KeywordInput = z.output<typeof keywordInputSchema>;

export const MAX_IMPORT_ROWS = 2000;

export const keywordImportSchema = z.object({
  rows: z
    .array(keywordInputSchema)
    .min(1, "The file has no keywords")
    .max(MAX_IMPORT_ROWS, `Import at most ${MAX_IMPORT_ROWS} keywords at a time`),
  /** Overwrite metrics on keywords that already exist. */
  updateExisting: z.boolean().default(true),
});

export const keywordIdsSchema = z
  .array(z.uuid("Invalid keyword ID"))
  .min(1, "Select at least one keyword")
  .max(500, "Select at most 500 keywords");
