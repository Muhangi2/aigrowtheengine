import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { ContentFormat, VersionSource } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";

/**
 * Creates the page version for a workflow run, at most once.
 *
 * A generation step may run again after its write succeeded (e.g. the
 * response to Inngest was lost). Keyed on (page, workflow run), a repeat
 * returns the existing version instead of adding a duplicate. A unique
 * index enforces the same rule in the database, so concurrent attempts
 * can't both succeed. Version numbers are allocated inside a transaction
 * and retried if two different runs race for the same number.
 */
export async function createPageVersionForRun(input: {
  organizationId: string;
  pageId: string;
  workflowRunId: string;
  title: string;
  content: string;
  contentFormat?: ContentFormat;
  metaTitle?: string | null;
  metaDescription?: string | null;
  slug?: string | null;
  h1?: string | null;
  outline?: Prisma.InputJsonValue;
  wordCount?: number | null;
  source?: VersionSource;
  changeSummary?: string | null;
}) {
  const db = getDb();
  const key = { pageId_workflowRunId: { pageId: input.pageId, workflowRunId: input.workflowRunId } };

  const existing = await db.pageVersion.findUnique({ where: key });
  if (existing) return { version: existing, created: false };

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const version = await db.$transaction(async (tx) => {
        const page = await tx.page.findFirst({
          where: { id: input.pageId, organizationId: input.organizationId },
          select: { id: true },
        });
        if (!page) throw new Error(`Page ${input.pageId} not found in organization`);

        const latest = await tx.pageVersion.aggregate({ where: { pageId: input.pageId }, _max: { versionNumber: true } });
        const created = await tx.pageVersion.create({
          data: {
            organizationId: input.organizationId,
            pageId: input.pageId,
            workflowRunId: input.workflowRunId,
            versionNumber: (latest._max.versionNumber ?? 0) + 1,
            title: input.title,
            content: input.content,
            contentFormat: input.contentFormat ?? "MARKDOWN",
            metaTitle: input.metaTitle,
            metaDescription: input.metaDescription,
            slug: input.slug,
            h1: input.h1,
            outline: input.outline,
            wordCount: input.wordCount,
            source: input.source ?? "AI_GENERATED",
            changeSummary: input.changeSummary,
          },
        });
        await tx.page.update({ where: { id: input.pageId }, data: { currentVersionId: created.id } });
        return created;
      });
      return { version, created: true };
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
      // Either another attempt of this run won (return its version) or a
      // different run took this version number (try the next one).
      const winner = await db.pageVersion.findUnique({ where: key });
      if (winner) return { version: winner, created: false };
    }
  }
  throw new Error("Couldn't allocate a page version number after several attempts");
}
