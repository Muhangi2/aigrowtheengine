import { Marked } from "marked";
import type { PageDocument } from "@/lib/pages/document";

/**
 * Converts a page to the HTML stored in WordPress post content.
 *
 * - The H1 isn't included: WordPress themes render the post title as the H1.
 * - Raw HTML in the Markdown is escaped, so content can't inject markup.
 * - JSON-LD goes in <script type="application/ld+json"> blocks. WordPress
 *   strips these unless the user can post unfiltered HTML; verification
 *   reports that so it can be added through an SEO plugin instead.
 * - A marker comment identifies posts created by this app, so a retried
 *   publish adopts the post it created instead of making a duplicate.
 */

const marked = new Marked({ gfm: true, breaks: false, async: false });

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function markdownToHtml(markdown: string): string {
  // Neutralise raw HTML tags; Markdown syntax (including > quotes at line start) still works.
  const safe = markdown.replace(/</g, "&lt;");
  return (marked.parse(safe) as string).trim();
}

export const postMarker = (pageId: string) => `<!-- aige:page=${pageId} -->`;

export function hasPostMarker(content: string | undefined, pageId: string): boolean {
  return Boolean(content?.includes(postMarker(pageId)));
}

export function documentToWordPressHtml(
  doc: Pick<PageDocument, "sections" | "faqs">,
  options: { pageId: string; structuredData?: Record<string, unknown>[] },
): string {
  const parts: string[] = [];
  for (const section of doc.sections) {
    const tag = section.level === "h3" ? "h3" : "h2";
    parts.push(`<${tag}>${escapeHtml(section.heading)}</${tag}>`, markdownToHtml(section.body));
  }
  if (doc.faqs.length) {
    parts.push("<h2>Frequently asked questions</h2>");
    for (const faq of doc.faqs) parts.push(`<h3>${escapeHtml(faq.question)}</h3>`, markdownToHtml(faq.answer));
  }
  for (const ld of options.structuredData ?? []) {
    // "</" inside a script block would end it early.
    parts.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/<\//g, "<\\/")}</script>`);
  }
  parts.push(postMarker(options.pageId));
  return parts.join("\n\n");
}
