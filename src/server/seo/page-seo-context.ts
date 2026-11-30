import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { extractEntities, type PageEntity } from "@/lib/entities/extract";
import type { PageDocument } from "@/lib/pages/document";
import { canonicalUrlFor } from "@/lib/quality/checks";
import { hostOf } from "@/lib/quality/text";
import { buildStructuredData, type StructuredDataBlock } from "@/lib/schema/structured-data";
import { readStoredGeneration, type StoredGeneration } from "@/server/content/stored-version";
import { versionToDocument } from "@/server/pages/version-document";

/**
 * Everything the SEO features (entities, structured data, canonical URL)
 * need about one page version, loaded in one place so the page view, the
 * quality checks and publishing all see the same thing.
 */
export type PageSeoContext = {
  document: PageDocument;
  stored: StoredGeneration | null;
  website: {
    id: string;
    name: string;
    baseUrl: string;
    domain: string;
    industry: string | null;
    businessDescription: string | null;
    targetAudience: string | null;
    services: string[];
    targetLocations: string[];
    defaultLanguage: string;
    approvedFacts: string[];
  };
  page: {
    id: string;
    title: string;
    templateKey: string | null;
    templateInputs: Record<string, unknown> | null;
    primaryKeyword: string | null;
    publishedUrl: string | null;
  };
  entities: PageEntity[];
};

/** The relations toSeoContext needs. Reuse it when loading versions elsewhere. */
export const seoVersionInclude = {
  page: {
    include: {
      website: true,
      keyword: { select: { term: true } },
      opportunities: {
        take: 1,
        select: {
          templateKey: true,
          templateInputs: true,
          keywords: { where: { isPrimary: true }, select: { keyword: { select: { term: true } } } },
        },
      },
    },
  },
} satisfies Prisma.PageVersionInclude;

type VersionWithPage = Prisma.PageVersionGetPayload<{ include: typeof seoVersionInclude }>;

export async function loadPageSeoContext(organizationId: string, versionId: string): Promise<PageSeoContext> {
  const version = await getDb().pageVersion.findFirst({ where: { id: versionId, organizationId }, include: seoVersionInclude });
  if (!version) throw new NotFoundError("Page version");
  return toSeoContext(version);
}

/** Builds the context from a version loaded with its page, website and opportunity. */
export function toSeoContext(version: VersionWithPage): PageSeoContext {
  const { page } = version;
  const w = page.website;
  const opportunity = page.opportunities[0];
  const document = versionToDocument(version);
  const website: PageSeoContext["website"] = {
    id: w.id,
    name: w.name,
    baseUrl: w.baseUrl,
    domain: w.domain,
    industry: w.industry,
    businessDescription: w.businessDescription,
    targetAudience: w.targetAudience,
    services: w.services,
    targetLocations: w.targetLocations,
    defaultLanguage: w.defaultLanguage,
    approvedFacts: w.approvedFacts,
  };
  const pageInfo: PageSeoContext["page"] = {
    id: page.id,
    title: page.title,
    templateKey: opportunity?.templateKey ?? page.templateKey,
    templateInputs: (opportunity?.templateInputs ?? null) as Record<string, unknown> | null,
    primaryKeyword: opportunity?.keywords[0]?.keyword.term ?? page.keyword?.term ?? null,
    publishedUrl: page.publishedUrl,
  };
  return {
    document,
    stored: readStoredGeneration(version.outline),
    website,
    page: pageInfo,
    entities: extractEntities({ document, website, page: pageInfo }),
  };
}

/**
 * The URL the page lives at: its WordPress URL once live (permalinks can
 * differ from the slug), otherwise base URL + slug. A WordPress URL on
 * another host (a staging site) isn't the public URL, so it's ignored.
 */
export function pageSelfUrl(context: Pick<PageSeoContext, "document" | "website" | "page">): string {
  const live = context.page.publishedUrl;
  const host = live ? hostOf(live) : null;
  if (live && host && (host === context.website.domain || host.endsWith(`.${context.website.domain}`))) return live;
  return canonicalUrlFor(context.website.baseUrl, context.document.slug);
}

/** The page's structured data, built from its current content (see src/lib/schema). */
export function pageStructuredData(context: PageSeoContext): StructuredDataBlock[] {
  return buildStructuredData({
    document: context.document,
    website: context.website,
    page: context.page,
    entities: context.entities,
    canonicalUrl: pageSelfUrl(context),
    aiBlocks: context.stored?.structuredData ?? [],
  });
}
