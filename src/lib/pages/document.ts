/**
 * The editable shape of a page version, shared by the editor (browser) and
 * the server. Pure functions only.
 */

export type PageSection = { heading: string; level: "h2" | "h3"; body: string };
export type PageFaq = { question: string; answer: string };

export type PageDocument = {
  seoTitle: string;
  metaDescription: string;
  slug: string;
  h1: string;
  sections: PageSection[];
  faqs: PageFaq[];
};

const PLACEHOLDER = /\[ADD:[^\]]*\]/g;

/** `[ADD: …]` placeholders still waiting for real information. */
export function findPlaceholders(doc: Pick<PageDocument, "h1" | "sections" | "faqs" | "seoTitle" | "metaDescription">): string[] {
  const text = [
    doc.seoTitle,
    doc.metaDescription,
    doc.h1,
    ...doc.sections.flatMap((s) => [s.heading, s.body]),
    ...doc.faqs.flatMap((f) => [f.question, f.answer]),
  ].join("\n");
  return text.match(PLACEHOLDER) ?? [];
}

/** Main content as Markdown: H1, sections, then FAQs. */
export function documentToMarkdown(doc: Pick<PageDocument, "h1" | "sections" | "faqs">): string {
  const parts = [`# ${doc.h1}`];
  for (const section of doc.sections) {
    parts.push(`${section.level === "h3" ? "###" : "##"} ${section.heading}`, section.body);
  }
  if (doc.faqs.length) {
    parts.push("## Frequently asked questions");
    for (const faq of doc.faqs) parts.push(`### ${faq.question}`, faq.answer);
  }
  return parts.join("\n\n") + "\n";
}

/** FAQPage JSON-LD built from the FAQs, so it always matches the visible content. */
export function buildFaqJsonLd(faqs: PageFaq[]): Record<string, unknown> | null {
  if (faqs.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

export function countWords(text: string): number {
  const prose = text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // [anchor](url) → anchor
    .replace(/https?:\/\/\S+/g, " ") // bare URLs aren't words
    .replace(/[#*_>`[\]()-]/g, " ");
  return (prose.match(/\p{L}[\p{L}\p{N}'’]*/gu) ?? []).length;
}

export function documentWordCount(doc: Pick<PageDocument, "sections" | "faqs">): number {
  return countWords([...doc.sections.map((s) => s.body), ...doc.faqs.map((f) => f.answer)].join("\n"));
}

/** Whether two documents have the same content (ignoring surrounding whitespace). */
export function documentsEqual(a: PageDocument, b: PageDocument): boolean {
  const norm = (d: PageDocument) =>
    JSON.stringify({
      seoTitle: d.seoTitle.trim(),
      metaDescription: d.metaDescription.trim(),
      slug: d.slug.trim(),
      h1: d.h1.trim(),
      sections: d.sections.map((s) => ({ heading: s.heading.trim(), level: s.level, body: s.body.trim() })),
      faqs: d.faqs.map((f) => ({ question: f.question.trim(), answer: f.answer.trim() })),
    });
  return norm(a) === norm(b);
}
