import type { PageDocument } from "@/lib/pages/document";

/** Markdown links: [anchor](url) */
export const MARKDOWN_LINK = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/** Plain text from Markdown: links become their anchor text, syntax removed. */
export function stripMarkdown(markdown: string): string {
  return markdown
    .replace(MARKDOWN_LINK, "$1")
    .replace(/`{1,3}[^`]*`{1,3}/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** All visible text of a page, in reading order. */
export function documentText(doc: Pick<PageDocument, "h1" | "sections" | "faqs">): string {
  return [
    doc.h1,
    ...doc.sections.flatMap((s) => [s.heading, stripMarkdown(s.body)]),
    ...doc.faqs.flatMap((f) => [f.question, stripMarkdown(f.answer)]),
  ].join("\n");
}

/** Lower-cased words, accents folded. */
export function words(text: string): string[] {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

const STOP_WORDS = new Set("a an and are as at be by for from in is it of on or the to with your you our we".split(" "));

/** Meaningful words (no stop words, at least 3 letters). */
export function keywords(text: string): string[] {
  return words(text).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

/** True if every meaningful word of `phrase` appears in `text`. */
export function containsPhraseLoosely(text: string, phrase: string): boolean {
  const haystack = new Set(words(text));
  const needles = keywords(phrase);
  return needles.length > 0 && needles.every((w) => haystack.has(w));
}

export function normalizeUrl(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[#?].*$/, "")
    .replace(/\/+$/, "");
}

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}
