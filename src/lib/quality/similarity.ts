import { words } from "./text";

/**
 * Near-duplicate detection with word shingles (overlapping 5-word runs).
 *
 * Containment = shared shingles / shingles of the smaller page. It catches
 * "same page, different city" doorway pages: swapping a place name changes
 * only the few shingles that contain it.
 */

const SHINGLE_SIZE = 5;
const MAX_WORDS = 6000;

export function shingles(text: string, size = SHINGLE_SIZE): Set<string> {
  const tokens = words(text).slice(0, MAX_WORDS);
  const result = new Set<string>();
  for (let i = 0; i + size <= tokens.length; i++) result.add(tokens.slice(i, i + size).join(" "));
  return result;
}

export function containment(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const s of small) if (large.has(s)) shared++;
  return shared / small.size;
}

/** Paragraphs that appear more than once on the same page. */
export function repeatedParagraphs(paragraphs: string[], minWords = 12): string[] {
  const seen = new Map<string, number>();
  for (const p of paragraphs) {
    const key = words(p).join(" ");
    if (key.split(" ").length < minWords) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return [...seen.entries()].filter(([, n]) => n > 1).map(([k]) => k.split(" ").slice(0, 10).join(" ") + "…");
}
