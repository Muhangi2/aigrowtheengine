import Papa from "papaparse";
import { SearchIntent } from "@/generated/prisma/enums";
import { MAX_IMPORT_ROWS, keywordInputSchema, type KeywordInput } from "@/lib/validation/keyword";
import { normalizeKeyword } from "./normalize";

/**
 * Parses keyword CSVs exported from common SEO tools (Google Keyword
 * Planner, Ahrefs, Semrush, Search Console) or written by hand. Pure, so
 * it runs in the browser for a preview and again on the server.
 */

/** Recognised header names (lower-cased, punctuation stripped) per field. */
const HEADER_ALIASES: Record<keyof KeywordInput, string[]> = {
  term: ["keyword", "keywords", "term", "query", "search term", "top queries", "keyword phrase"],
  searchVolume: ["volume", "search volume", "avg monthly searches", "monthly searches", "sv", "avg searches"],
  difficulty: ["difficulty", "keyword difficulty", "kd", "kd %", "seo difficulty"],
  cpc: ["cpc", "cpc usd", "cost per click", "top of page bid high range"],
  intent: ["intent", "search intent", "intents"],
  country: ["country", "country code", "location", "database"],
  language: ["language", "lang", "language code"],
};

const INTENT_ALIASES: Record<string, SearchIntent> = {
  informational: "INFORMATIONAL",
  info: "INFORMATIONAL",
  i: "INFORMATIONAL",
  navigational: "NAVIGATIONAL",
  nav: "NAVIGATIONAL",
  n: "NAVIGATIONAL",
  commercial: "COMMERCIAL",
  c: "COMMERCIAL",
  transactional: "TRANSACTIONAL",
  t: "TRANSACTIONAL",
};

export type CsvRowError = { line: number; message: string };

export type ParsedKeywordCsv = {
  rows: KeywordInput[];
  errors: CsvRowError[];
  /** Rows dropped because the same keyword appeared earlier in the file. */
  duplicates: number;
  /** Which recognised columns were found, e.g. { term: "Keyword", searchVolume: "Volume" }. */
  columns: Partial<Record<keyof KeywordInput, string>>;
};

const cleanHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9% ]+/g, " ").replace(/\s+/g, " ").trim();

function mapColumns(headers: string[]) {
  const columns: Partial<Record<keyof KeywordInput, string>> = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [keyof KeywordInput, string[]][]) {
    const match = headers.find((h) => aliases.includes(cleanHeader(h)));
    if (match) columns[field] = match;
  }
  return columns;
}

/** "1,200" → "1200", "45%" → "45", "$1.20" → "1.20", "–"/"n/a" → "". */
function cleanNumber(raw: string | undefined) {
  const value = (raw ?? "").trim();
  if (!value || /^(-|–|—|n\/?a|null)$/i.test(value)) return "";
  // Ranges like "1K – 10K" (Keyword Planner) aren't exact; skip them.
  if (/[–-]\s*\d|k\b/i.test(value) && !/^\d[\d,]*(\.\d+)?$/.test(value)) return "";
  return value.replace(/[,$€£%\s]/g, "");
}

function cleanIntent(raw: string | undefined): SearchIntent | null {
  // Some tools list several ("Commercial, Informational"); use the first.
  const first = (raw ?? "").split(/[,;/]/)[0]?.trim().toLowerCase();
  return (first && INTENT_ALIASES[first]) || null;
}

const cleanCode = (raw: string | undefined) => {
  const value = (raw ?? "").trim();
  return value ? value.toLowerCase() : undefined;
};

export function parseKeywordCsv(text: string): ParsedKeywordCsv {
  const result = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });

  const headers = result.meta.fields ?? [];
  const columns = mapColumns(headers);
  const errors: CsvRowError[] = [];

  if (!columns.term) {
    // A single unnamed column of keywords is common: treat the header as the first keyword.
    if (headers.length === 1) {
      return parseKeywordCsv(`keyword\n${text.replace(/^﻿/, "")}`);
    }
    return {
      rows: [],
      errors: [{ line: 1, message: 'Couldn\'t find a keyword column. Name one column "Keyword".' }],
      duplicates: 0,
      columns,
    };
  }

  const rows: KeywordInput[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  result.data.forEach((record, index) => {
    const line = index + 2; // 1-based, after the header row
    const parsed = keywordInputSchema.safeParse({
      term: record[columns.term!] ?? "",
      searchVolume: cleanNumber(columns.searchVolume && record[columns.searchVolume]),
      difficulty: cleanNumber(columns.difficulty && record[columns.difficulty]),
      cpc: cleanNumber(columns.cpc && record[columns.cpc]),
      intent: cleanIntent(columns.intent && record[columns.intent]),
      country: cleanCode(columns.country && record[columns.country]),
      language: cleanCode(columns.language && record[columns.language]),
    });

    if (!parsed.success) {
      errors.push({ line, message: parsed.error.issues[0]?.message ?? "Invalid row" });
      return;
    }
    const key = `${normalizeKeyword(parsed.data.term)}|${parsed.data.country ?? ""}|${parsed.data.language ?? ""}`;
    if (seen.has(key)) {
      duplicates++;
      return;
    }
    seen.add(key);
    rows.push(parsed.data);
  });

  if (rows.length > MAX_IMPORT_ROWS) {
    errors.unshift({ line: 0, message: `Only the first ${MAX_IMPORT_ROWS} keywords will be imported.` });
    rows.length = MAX_IMPORT_ROWS;
  }

  return { rows, errors, duplicates, columns };
}
