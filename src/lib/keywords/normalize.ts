/** The form keywords are compared and de-duplicated in: lower-case, trimmed, single spaces. */
export function normalizeKeyword(term: string): string {
  return term.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
