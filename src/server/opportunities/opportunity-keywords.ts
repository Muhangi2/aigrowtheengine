import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { computeOpportunityScore } from "@/lib/opportunities/scoring";

/**
 * Keeps derived opportunity data correct after keywords change: recomputes
 * the score and makes sure each opportunity with keywords has exactly one
 * primary keyword. Call inside the same transaction as the change.
 */
export async function recalculateOpportunities(
  tx: Prisma.TransactionClient,
  target: { opportunityIds?: string[]; keywordIds?: string[] },
) {
  let opportunityIds = target.opportunityIds ?? [];
  if (target.keywordIds?.length) {
    const links = await tx.opportunityKeyword.findMany({
      where: { keywordId: { in: target.keywordIds } },
      select: { opportunityId: true },
      distinct: ["opportunityId"],
    });
    opportunityIds = [...new Set([...opportunityIds, ...links.map((l) => l.opportunityId)])];
  }
  if (opportunityIds.length === 0) return;

  const opportunities = await tx.seoOpportunity.findMany({
    where: { id: { in: opportunityIds } },
    select: {
      id: true,
      score: true,
      keywords: {
        orderBy: { createdAt: "asc" },
        select: { keywordId: true, isPrimary: true, keyword: { select: { searchVolume: true, difficulty: true } } },
      },
    },
  });

  for (const opportunity of opportunities) {
    const score = computeOpportunityScore(opportunity.keywords.map((k) => k.keyword));
    if (score !== opportunity.score) {
      await tx.seoOpportunity.update({ where: { id: opportunity.id }, data: { score } });
    }
    // If the primary keyword was deleted, promote the oldest remaining one.
    if (opportunity.keywords.length > 0 && !opportunity.keywords.some((k) => k.isPrimary)) {
      await tx.opportunityKeyword.update({
        where: { opportunityId_keywordId: { opportunityId: opportunity.id, keywordId: opportunity.keywords[0].keywordId } },
        data: { isPrimary: true },
      });
    }
  }
}
