import type { Prisma } from "@/generated/prisma/client";
import type { PageDocument } from "@/lib/pages/document";
import { readStoredGeneration } from "@/server/content/stored-version";

type VersionRow = Prisma.PageVersionGetPayload<object>;

/** The editable document for a stored version. */
export function versionToDocument(version: VersionRow): PageDocument {
  const stored = readStoredGeneration(version.outline);
  return {
    seoTitle: version.metaTitle ?? version.title,
    metaDescription: version.metaDescription ?? "",
    slug: version.slug ?? "",
    h1: version.h1 ?? version.title,
    sections: stored?.sections ?? [{ heading: "Content", level: "h2", body: version.content.replace(/^# .*\n+/, "") }],
    faqs: stored?.faqs ?? [],
  };
}

