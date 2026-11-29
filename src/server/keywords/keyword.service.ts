import "server-only";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { Prisma } from "@/generated/prisma/client";
import type { SearchIntent } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { normalizeKeyword } from "@/lib/keywords/normalize";
import { keywordIdsSchema, keywordImportSchema, keywordInputSchema, type KeywordInput } from "@/lib/validation/keyword";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { recalculateOpportunities } from "@/server/opportunities/opportunity-keywords";
import { getWebsite } from "@/server/websites/website.service";

/**
 * Keywords belong to a website. Reads need content:view; adding, importing
 * and deleting need content:create / content:edit (editors and up).
 */

export type KeywordFilters = { search?: string; intent?: SearchIntent; unassigned?: boolean };

export async function listKeywords(ctx: AuthContext, websiteId: string, filters: KeywordFilters = {}) {
  const website = await getWebsite(ctx, websiteId); // authorizes + tenant check
  const search = filters.search?.trim();

  return getDb().keyword.findMany({
    where: {
      organizationId: ctx.organizationId,
      websiteId: website.id,
      ...(search ? { normalizedTerm: { contains: normalizeKeyword(search) } } : {}),
      ...(filters.intent ? { intent: filters.intent } : {}),
      ...(filters.unassigned ? { opportunityLinks: { none: {} } } : {}),
    },
    orderBy: [{ searchVolume: { sort: "desc", nulls: "last" } }, { normalizedTerm: "asc" }],
    take: 1000,
    select: {
      id: true,
      term: true,
      intent: true,
      searchVolume: true,
      difficulty: true,
      cpc: true,
      country: true,
      language: true,
      source: true,
      createdAt: true,
      _count: { select: { opportunityLinks: true } },
    },
  });
}

export async function addKeyword(ctx: AuthContext, websiteId: string, input: unknown) {
  authorize(ctx, "content:create");
  const website = await getWebsite(ctx, websiteId);
  const data = keywordInputSchema.parse(input);

  try {
    return await getDb().$transaction(async (tx) => {
      const keyword = await tx.keyword.create({
        data: { ...toColumns(data, website), organizationId: ctx.organizationId, websiteId: website.id, source: "MANUAL" },
      });
      await recordAuditEvent(ctx, { action: "keyword.created", entityType: "keyword", entityId: keyword.id }, tx);
      return keyword;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("This keyword is already tracked for this website");
    }
    throw error;
  }
}

export type ImportSummary = { created: number; updated: number; unchanged: number };

/**
 * Imports keywords (already parsed from CSV). New keywords are created;
 * existing ones get their metrics updated when `updateExisting` is set and
 * a value was provided. Runs in one transaction: all or nothing.
 */
export async function importKeywords(ctx: AuthContext, websiteId: string, input: unknown): Promise<ImportSummary> {
  authorize(ctx, "content:create");
  await enforceRateLimit(ctx, "keywords.import");
  const website = await getWebsite(ctx, websiteId);
  const { rows, updateExisting } = keywordImportSchema.parse(input);
  const db = getDb();

  // Collapse duplicates within the import (last one wins).
  const byKey = new Map<string, ReturnType<typeof toColumns>>();
  for (const row of rows) {
    const columns = toColumns(row, website);
    byKey.set(identity(columns), columns);
  }

  return db.$transaction(
    async (tx) => {
      const existing = await tx.keyword.findMany({
        where: { websiteId: website.id, normalizedTerm: { in: [...new Set([...byKey.values()].map((c) => c.normalizedTerm))] } },
        select: { id: true, normalizedTerm: true, country: true, language: true, searchVolume: true, difficulty: true, cpc: true, intent: true },
      });
      const existingByKey = new Map(existing.map((k) => [identity(k), k]));

      const toCreate = [...byKey.entries()].filter(([key]) => !existingByKey.has(key)).map(([, c]) => c);
      await tx.keyword.createMany({
        data: toCreate.map((c) => ({ ...c, organizationId: ctx.organizationId, websiteId: website.id, source: "IMPORT" as const })),
        skipDuplicates: true,
      });

      let updated = 0;
      let unchanged = 0;
      const touchedIds: string[] = [];
      for (const [key, columns] of byKey) {
        const current = existingByKey.get(key);
        if (!current) continue;
        const changes = updateExisting ? metricChanges(current, columns) : {};
        if (Object.keys(changes).length === 0) {
          unchanged++;
          continue;
        }
        await tx.keyword.update({ where: { id: current.id }, data: { ...changes, metricsUpdatedAt: new Date() } });
        touchedIds.push(current.id);
        updated++;
      }

      // Metrics changed, so the scores of opportunities using these keywords change too.
      if (touchedIds.length) await recalculateOpportunities(tx, { keywordIds: touchedIds });

      const summary = { created: toCreate.length, updated, unchanged };
      await recordAuditEvent(
        ctx,
        { action: "keyword.imported", entityType: "website", entityId: website.id, metadata: summary },
        tx,
      );
      return summary;
    },
    { timeout: 30_000 },
  );
}

/** Deletes keywords from a website. They're removed from any opportunities too. */
export async function deleteKeywords(ctx: AuthContext, websiteId: string, keywordIds: unknown) {
  authorize(ctx, "content:edit");
  const website = await getWebsite(ctx, websiteId);
  const ids = keywordIdsSchema.parse(keywordIds);

  return getDb().$transaction(async (tx) => {
    const affected = await tx.opportunityKeyword.findMany({
      where: { websiteId: website.id, keywordId: { in: ids } },
      select: { opportunityId: true },
      distinct: ["opportunityId"],
    });
    const { count } = await tx.keyword.deleteMany({
      where: { id: { in: ids }, websiteId: website.id, organizationId: ctx.organizationId },
    });
    if (count === 0) throw new NotFoundError("Keywords");
    await recalculateOpportunities(tx, { opportunityIds: affected.map((a) => a.opportunityId) });
    await recordAuditEvent(
      ctx,
      { action: "keyword.deleted", entityType: "website", entityId: website.id, metadata: { count } },
      tx,
    );
    return { deleted: count };
  });
}

function toColumns(data: KeywordInput, website: { defaultCountry: string; defaultLanguage: string }) {
  return {
    term: data.term,
    normalizedTerm: normalizeKeyword(data.term),
    country: data.country ?? website.defaultCountry,
    language: data.language ?? website.defaultLanguage,
    intent: data.intent,
    searchVolume: data.searchVolume,
    difficulty: data.difficulty,
    cpc: data.cpc === null ? null : new Prisma.Decimal(data.cpc),
    metricsUpdatedAt:
      data.searchVolume !== null || data.difficulty !== null || data.cpc !== null ? new Date() : null,
  };
}

const identity = (k: { normalizedTerm: string; country: string; language: string }) =>
  `${k.normalizedTerm}|${k.country}|${k.language}`;

/** Only provided values overwrite; blanks in the file never erase existing data. */
function metricChanges(
  current: { searchVolume: number | null; difficulty: number | null; cpc: Prisma.Decimal | null; intent: SearchIntent | null },
  next: ReturnType<typeof toColumns>,
) {
  const changes: Prisma.KeywordUpdateInput = {};
  if (next.searchVolume !== null && next.searchVolume !== current.searchVolume) changes.searchVolume = next.searchVolume;
  if (next.difficulty !== null && next.difficulty !== current.difficulty) changes.difficulty = next.difficulty;
  if (next.cpc !== null && !next.cpc.equals(current.cpc ?? -1)) changes.cpc = next.cpc;
  if (next.intent !== null && next.intent !== current.intent) changes.intent = next.intent;
  return changes;
}
