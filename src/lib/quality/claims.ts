import { words } from "./text";

/**
 * Finds specific, checkable claims in page text and tests whether the
 * approved facts or business description support them.
 *
 * Detection is pattern-based, so it can't understand every claim; it covers
 * the ones that most often get invented: prices, phone numbers, emails,
 * years in business, percentages, customer and review counts, ratings,
 * credentials, guarantees, availability and superlatives.
 */

export type ClaimKind =
  | "price"
  | "percentage"
  | "phone"
  | "email"
  | "founding_year"
  | "experience"
  | "count"
  | "rating"
  | "credential"
  | "guarantee"
  | "availability"
  | "superlative";

type Pattern = {
  kind: ClaimKind;
  pattern: RegExp;
  /** fail: a specific fact that must be supported. warn: marketing language to check. */
  severity: "fail" | "warn";
  /** How to tell whether the facts support it. */
  support: "digits" | "words";
};

const PATTERNS: Pattern[] = [
  { kind: "price", pattern: /(?:[$€£]\s?\d[\d,]*(?:\.\d{1,2})?)|(?:\b\d[\d,]*(?:\.\d{1,2})?\s?(?:dollars|usd|eur|euros|gbp|pounds)\b)/gi, severity: "fail", support: "digits" },
  { kind: "percentage", pattern: /\b\d{1,3}(?:\.\d+)?\s?(?:%|percent\b)/gi, severity: "fail", support: "digits" },
  { kind: "phone", pattern: /(?:\+\d{1,3}[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, severity: "fail", support: "digits" },
  { kind: "email", pattern: /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, severity: "fail", support: "words" },
  { kind: "founding_year", pattern: /\b(?:since|established|founded|est\.?|serving\s+\w+\s+since)\s+(?:in\s+)?(?:19|20)\d{2}\b/gi, severity: "fail", support: "digits" },
  { kind: "experience", pattern: /\b\d+\+?\s+(?:years?|decades?)\s+(?:of\s+)?(?:experience|in business|serving|in the (?:industry|trade))/gi, severity: "fail", support: "digits" },
  { kind: "count", pattern: /\b\d[\d,]*\+?\s+(?:happy\s+|satisfied\s+)?(?:customers|clients|reviews|projects|jobs|homes|families|businesses|installations)\b/gi, severity: "fail", support: "digits" },
  { kind: "rating", pattern: /\b\d(?:\.\d)?\s?(?:\/\s?5|out of (?:5|five)|-star|\s?stars?)\b/gi, severity: "fail", support: "digits" },
  { kind: "credential", pattern: /\b(?:licen[cs]ed|certified|accredited|insured|bonded|award[- ]winning)\b/gi, severity: "warn", support: "words" },
  { kind: "guarantee", pattern: /\b(?:guarantee[ds]?|money[- ]back|lifetime warranty|warranty)\b/gi, severity: "warn", support: "words" },
  { kind: "availability", pattern: /\b(?:24\s?\/\s?7|24[- ]hours?|same[- ]day|within \d+ (?:minutes|hours))\b/gi, severity: "warn", support: "words" },
  { kind: "superlative", pattern: /(?:#\s?1\b|\bnumber one\b|\bno\.?\s?1\b|\bthe best\b|\bbest in\b|\bleading\b|\bcheapest\b|\blowest prices?\b|\bfastest\b|\btop[- ]rated\b)/gi, severity: "warn", support: "words" },
];

export type DetectedClaim = { kind: ClaimKind; text: string; severity: "fail" | "warn"; supported: boolean };

const digitsOf = (s: string) => s.replace(/\D/g, "");

/** Short context around a match, within its own line (field), for the report. */
function excerpt(text: string, index: number, length: number) {
  const lineStart = text.lastIndexOf("\n", index) + 1;
  const lineEndRaw = text.indexOf("\n", index + length);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  let start = Math.max(lineStart, index - 40);
  let end = Math.min(lineEnd, index + length + 40);
  // Snap to word boundaries.
  if (start > lineStart) start = text.indexOf(" ", start) + 1 || start;
  if (end < lineEnd) end = text.lastIndexOf(" ", end) > index + length ? text.lastIndexOf(" ", end) : end;
  return `${start > lineStart ? "…" : ""}${text.slice(start, end).trim()}${end < lineEnd ? "…" : ""}`;
}

export function detectClaims(text: string, facts: string): DetectedClaim[] {
  const factDigits = new Set((facts.match(/\d[\d,.]*/g) ?? []).map(digitsOf).filter(Boolean));
  const factDigitString = digitsOf(facts);
  const factWords = new Set(words(facts));
  const compact = (v: string) => v.toLowerCase().replace(/\s+/g, "");
  const factsCompact = compact(facts);
  const found = new Map<string, DetectedClaim>();

  for (const { kind, pattern, severity, support } of PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const raw = match[0];
      let supported: boolean;
      if (support === "digits") {
        const digits = digitsOf(raw);
        // Phone numbers: compare all digits; other numbers: the number must appear in the facts.
        supported = kind === "phone" ? digits.length >= 7 && factDigitString.includes(digits.slice(-7)) : digits.length > 0 && factDigits.has(digits);
      } else {
        const claimWords = words(raw).filter((w) => w.length > 2);
        supported =
          // Exact mention in the facts, e.g. "24/7" or an email address.
          factsCompact.includes(compact(raw)) ||
          // Stem-ish match: "licensed" is supported by "licence" or "license".
          (claimWords.length > 0 &&
            claimWords.every((w) => [...factWords].some((f) => f.startsWith(w.slice(0, 6)) || w.startsWith(f.slice(0, 6)))));
      }
      const key = `${kind}:${raw.toLowerCase()}`;
      if (!found.has(key)) {
        found.set(key, { kind, text: excerpt(text, match.index ?? 0, raw.length), severity, supported });
      }
    }
  }
  return [...found.values()];
}

/** Phrases that cite research or statistics, which need a source. */
const RESEARCH_PATTERN = /\b(?:studies (?:show|suggest|found)|research (?:shows|suggests|found)|according to (?:a |the )?(?:study|survey|report|research)|statistics show|a recent (?:study|survey|report)|survey(?:s)? (?:found|show)|experts (?:say|agree))\b/gi;

export function detectResearchCitations(text: string): string[] {
  return [...new Set([...text.matchAll(RESEARCH_PATTERN)].map((m) => excerpt(text, m.index ?? 0, m[0].length)))];
}
