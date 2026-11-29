import type { PageDocument } from "@/lib/pages/document";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";

/** How the page would appear in search results. */
export function SearchPreview({ doc, baseUrl }: { doc: Pick<PageDocument, "seoTitle" | "metaDescription" | "slug">; baseUrl: string }) {
  const host = baseUrl.replace(/^https?:\/\//, "");
  return (
    <div className="space-y-1 rounded-lg border bg-background p-4" aria-label="Search result preview">
      <p className="truncate text-xs text-muted-foreground">
        {host} › {doc.slug || "…"}
      </p>
      <p className="line-clamp-1 text-lg leading-snug text-blue-700 dark:text-blue-400">{doc.seoTitle || "Untitled page"}</p>
      <p className="line-clamp-2 text-sm text-muted-foreground">{doc.metaDescription || "No meta description."}</p>
    </div>
  );
}

/**
 * The page body as a reader would see it: H1, sections, FAQs. Used for the
 * read-only view and the editor's live preview.
 */
export function ArticlePreview({ doc, className }: { doc: Pick<PageDocument, "h1" | "sections" | "faqs">; className?: string }) {
  return (
    <article className={cn("mx-auto max-w-2xl space-y-6", className)}>
      <h1 className="text-3xl font-semibold tracking-tight text-balance">{doc.h1 || "Untitled"}</h1>
      {doc.sections.map((section, i) => (
        <section key={i} className="space-y-2">
          {section.level === "h3" ? (
            <h3 className="text-base font-semibold">{section.heading}</h3>
          ) : (
            <h2 className="text-xl font-semibold tracking-tight">{section.heading}</h2>
          )}
          <Markdown className="text-[15px] leading-7">{section.body}</Markdown>
        </section>
      ))}
      {doc.faqs.length > 0 && (
        <section className="space-y-4 border-t pt-6">
          <h2 className="text-xl font-semibold tracking-tight">Frequently asked questions</h2>
          {doc.faqs.map((faq, i) => (
            <div key={i} className="space-y-1">
              <h3 className="font-semibold">{faq.question}</h3>
              <Markdown className="text-[15px] leading-7">{faq.answer}</Markdown>
            </div>
          ))}
        </section>
      )}
    </article>
  );
}
