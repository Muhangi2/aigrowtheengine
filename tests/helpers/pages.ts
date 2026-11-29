import { buildFaqJsonLd, documentToMarkdown, type PageDocument } from "@/lib/pages/document";
import { db } from "./db";
import type { setupSeoTenant } from "./seo";

/** Varied, deterministic prose so pages are distinct unless copied. */
export function prose(seed: number, n: number): string {
  const vocab =
    "leak pipe water heater drain valve pressure repair install inspect crew truck parts quote visit kitchen bathroom basement flood damage safety code permit tank boiler shower faucet toilet sewer camera trench replace fitting copper joint seal flow winter frozen burst weekend night booking arrival estimate tidy careful honest local family neighbor street district suburb county bridge river hill park market".split(" ");
  let x = seed;
  return (
    Array.from({ length: n }, () => {
      x = (x * 1103515245 + 12345) % 2147483648;
      return vocab[x % vocab.length];
    }).join(" ") + "."
  );
}

/** A page document that passes the quality checks for a tenant from setupSeoTenant("Acme"). */
export function qualityDoc(city: string, seed: number, overrides: Partial<PageDocument> = {}): PageDocument {
  const faqs = [{ question: `Do you cover all of ${city}?`, answer: `Yes, Acme Site covers every part of ${city}.` }];
  return {
    seoTitle: `Emergency Plumbing in ${city} | Acme Site`,
    metaDescription: `Emergency plumbing in ${city} from Acme Site. Leaks, bursts and blockages fixed by local plumbers. See the areas we cover and how to book a visit.`,
    slug: `emergency-plumbing-${city.toLowerCase().replace(/\W+/g, "-")}`,
    h1: `Emergency Plumbing in ${city}`,
    sections: [1, 2, 3].map((i) => ({
      heading: `Part ${i} for ${city}`,
      level: "h2" as const,
      body: `Acme Site helps homeowners in ${city}. ${prose(seed + i, 200)} We serve ${city} daily.`,
    })),
    faqs,
    ...overrides,
  };
}

/** Creates a draft page whose current version holds `document`. */
export async function createPageWithDocument(t: Awaited<ReturnType<typeof setupSeoTenant>>, document: PageDocument) {
  const page = await db.page.create({
    data: { organizationId: t.org.id, websiteId: t.website.id, title: document.h1, slug: document.slug, status: "DRAFT" },
  });
  const version = await db.pageVersion.create({
    data: {
      organizationId: t.org.id,
      pageId: page.id,
      versionNumber: 1,
      title: document.seoTitle,
      metaTitle: document.seoTitle,
      metaDescription: document.metaDescription,
      slug: document.slug,
      h1: document.h1,
      content: documentToMarkdown(document),
      source: "AI_GENERATED",
      outline: JSON.parse(
        JSON.stringify({
          kind: "generated-page",
          sections: document.sections,
          faqs: document.faqs,
          internalLinks: [],
          structuredData: [{ type: "FAQPage", jsonLd: buildFaqJsonLd(document.faqs) }],
          sources: [],
          missingInformation: [],
          validation: { errors: [], warnings: [], wordCount: 600, removed: { internalLinks: 0, sources: 0, structuredData: 0 } },
          generation: null,
        }),
      ),
    },
  });
  await db.page.update({ where: { id: page.id }, data: { currentVersionId: version.id } });
  return { page, version };
}
