import type { PageEntity } from "@/lib/entities/extract";
import { buildFaqJsonLd, type PageDocument } from "@/lib/pages/document";

/**
 * Builds a page's schema.org structured data (JSON-LD) in code, from the
 * page content, the website profile and the page's entities. Pure and
 * deterministic, so the markup always matches what's on the page and a
 * changed FAQ or title can never leave stale markup behind.
 *
 * Built in code (and always replacing any AI version of the same type):
 *   Organization    the business: name, URL, description from its profile
 *   WebSite         the site the page belongs to
 *   WebPage         title, description, canonical URL, language, about/mentions
 *   BreadcrumbList  Home → page
 *   Service         service pages: service name, provider, areaServed, audience
 *   FAQPage         from the visible FAQs
 *
 * AI-written blocks are kept only for types we don't build (LocalBusiness,
 * Product, Article), and only if they pass validation (see validate.ts).
 * Nothing here invents facts: properties without a source are left out.
 */

export type StructuredDataOrigin = "built" | "ai";

export type StructuredDataBlock = {
  type: string;
  jsonLd: Record<string, unknown>;
  origin: StructuredDataOrigin;
};

export type StructuredDataInput = {
  document: Pick<PageDocument, "seoTitle" | "metaDescription" | "h1" | "faqs">;
  website: { name: string; baseUrl: string; businessDescription: string | null; defaultLanguage: string };
  page: { templateKey: string | null };
  entities: PageEntity[];
  /** The page's canonical URL (its own URL unless it points elsewhere). */
  canonicalUrl: string;
  /** Blocks the AI wrote during generation. */
  aiBlocks?: { type: string; jsonLd: Record<string, unknown> }[];
};

export const BUILT_TYPES = ["Organization", "WebSite", "WebPage", "BreadcrumbList", "Service", "FAQPage"] as const;

const CONTEXT = "https://schema.org";
const MAX_MENTIONS = 10;

const trimBase = (url: string) => url.replace(/\/+$/, "");

/** Stable node identifiers, so blocks can reference each other. */
export const schemaIds = (baseUrl: string, pageUrl: string) => ({
  organization: `${trimBase(baseUrl)}/#organization`,
  website: `${trimBase(baseUrl)}/#website`,
  webpage: `${pageUrl}#webpage`,
  breadcrumb: `${pageUrl}#breadcrumb`,
  service: `${pageUrl}#service`,
});

export function buildStructuredData(input: StructuredDataInput): StructuredDataBlock[] {
  const { document: d, website, page, entities, canonicalUrl } = input;
  const baseUrl = trimBase(website.baseUrl);
  const ids = schemaIds(baseUrl, canonicalUrl);
  const ref = (id: string) => ({ "@id": id });
  const blocks: StructuredDataBlock[] = [];
  const built = (type: string, jsonLd: Record<string, unknown>) => blocks.push({ type, origin: "built", jsonLd: { "@context": CONTEXT, ...jsonLd } });

  const primary = entities.filter((e) => e.role === "primary");
  const service = page.templateKey === "service-location" || page.templateKey === "use-case" ? primary.find((e) => e.type === "service") : undefined;

  built("Organization", {
    "@type": "Organization",
    "@id": ids.organization,
    name: website.name,
    url: `${baseUrl}/`,
    ...(website.businessDescription ? { description: website.businessDescription } : {}),
  });

  built("WebSite", {
    "@type": "WebSite",
    "@id": ids.website,
    name: website.name,
    url: `${baseUrl}/`,
    inLanguage: website.defaultLanguage,
    publisher: ref(ids.organization),
  });

  const about = primary.filter((e) => e !== service && e.type !== "organization").map(entityNode);
  const mentions = entities
    .filter((e) => e.role !== "primary" && e.type !== "organization" && e.mentions > 0)
    .slice(0, MAX_MENTIONS)
    .map(entityNode);

  built("WebPage", {
    "@type": "WebPage",
    "@id": ids.webpage,
    url: canonicalUrl,
    name: d.seoTitle || d.h1,
    ...(d.metaDescription ? { description: d.metaDescription } : {}),
    inLanguage: website.defaultLanguage,
    isPartOf: ref(ids.website),
    publisher: ref(ids.organization),
    breadcrumb: ref(ids.breadcrumb),
    ...(service || about.length ? { about: [...(service ? [ref(ids.service)] : []), ...about] } : {}),
    ...(mentions.length ? { mentions } : {}),
  });

  built("BreadcrumbList", {
    "@type": "BreadcrumbList",
    "@id": ids.breadcrumb,
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${baseUrl}/` },
      { "@type": "ListItem", position: 2, name: d.h1 || d.seoTitle, item: canonicalUrl },
    ],
  });

  if (service) {
    const places = entities.filter((e) => e.type === "place" && (e.role === "primary" || e.mentions > 0));
    const audience = entities.find((e) => e.type === "audience" && (e.role !== "mention" || e.mentions > 0));
    built("Service", {
      "@type": "Service",
      "@id": ids.service,
      name: d.h1 || service.name,
      serviceType: service.name,
      url: canonicalUrl,
      ...(d.metaDescription ? { description: d.metaDescription } : {}),
      provider: ref(ids.organization),
      // Service + location pages serve their location; other pages the places they name.
      ...(places.length ? { areaServed: (page.templateKey === "service-location" ? places.filter((p) => p.role === "primary") : places).map(placeNode) } : {}),
      ...(audience ? { audience: { "@type": "Audience", audienceType: audience.name } } : {}),
    });
  }

  const faq = buildFaqJsonLd(d.faqs.filter((f) => f.question.trim() && f.answer.trim()));
  if (faq) blocks.push({ type: "FAQPage", origin: "built", jsonLd: { ...faq, "@id": `${canonicalUrl}#faq` } });

  // AI blocks only for types we don't build ourselves.
  const builtTypes = new Set<string>(BUILT_TYPES);
  for (const block of input.aiBlocks ?? []) {
    const type = String(block.jsonLd["@type"] ?? block.type);
    if (builtTypes.has(type) || builtTypes.has(block.type)) continue;
    blocks.push({ type, origin: "ai", jsonLd: { ...block.jsonLd, "@context": CONTEXT } });
  }
  return blocks;
}

function placeNode(entity: PageEntity) {
  return { "@type": "Place", name: entity.name };
}

const ENTITY_SCHEMA_TYPES: Record<PageEntity["type"], string> = {
  organization: "Organization",
  service: "Service",
  product: "Product",
  place: "Place",
  topic: "Thing",
  audience: "Audience",
  other: "Thing",
};

function entityNode(entity: PageEntity): Record<string, unknown> {
  const type = ENTITY_SCHEMA_TYPES[entity.type];
  // Product nodes need offers/reviews for rich results; as a plain mention, Thing is the honest type.
  if (type === "Product") return { "@type": "Thing", name: entity.name };
  if (type === "Audience") return { "@type": "Audience", audienceType: entity.name };
  return { "@type": type, name: entity.name };
}
