import "server-only";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { addDays } from "@/lib/analytics/dates";
import { findPagesToImprove, type PageMetrics } from "@/lib/analytics/recommendations";
import { normalizeUrl } from "@/lib/quality/text";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { getSearchConsoleConnection } from "@/server/google/connection.service";
import { getWebsite } from "@/server/websites/website.service";

/**
 * Read models for the analytics dashboard. Everything comes from stored
 * Search Console snapshots, i.e. past performance as Google reported it.
 * Averages of position are weighted by impressions, as Search Console does.
 */

export type Totals = { clicks: number; impressions: number; ctr: number; position: number | null };
type Raw = { clicks: bigint | number | null; impressions: bigint | number | null; weighted: number | null };

const toTotals = (r: Raw | undefined): Totals => {
  const clicks = Number(r?.clicks ?? 0);
  const impressions = Number(r?.impressions ?? 0);
  return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions && r?.weighted != null ? Number(r.weighted) : null };
};

const filtersSchema = z.object({ days: z.coerce.number().int().refine((d) => [7, 28, 90].includes(d)).catch(28).default(28) });

export async function getAnalyticsOverview(ctx: AuthContext, websiteId: string, rawFilters: unknown = {}) {
  authorize(ctx, "analytics:view");
  const website = await getWebsite(ctx, websiteId);
  const { days } = filtersSchema.parse(rawFilters);
  const db = getDb();
  const connection = await getSearchConsoleConnection(ctx, website.id);

  const [{ latest }] = await db.$queryRaw<{ latest: Date | null }[]>`
    SELECT max(date) AS latest FROM performance_snapshots WHERE website_id = ${website.id}::uuid AND organization_id = ${ctx.organizationId}::uuid
  `;
  const publishedPages = await db.page.findMany({
    where: { websiteId: website.id, organizationId: ctx.organizationId, status: "PUBLISHED", publishedUrl: { not: null } },
    select: { id: true, title: true, publishedUrl: true, publishedAt: true },
  });

  if (!latest) {
    return { website, connection, days, hasData: false as const, publishedPages: publishedPages.length };
  }

  const end = latest.toISOString().slice(0, 10);
  const start = addDays(end, 1 - days);
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(prevEnd, 1 - days);
  const scope = { websiteId: website.id, organizationId: ctx.organizationId };

  const totals = async (from: string, to: string) => {
    const [row] = await db.$queryRaw<Raw[]>`
      SELECT sum(clicks) AS clicks, sum(impressions) AS impressions, sum(position * impressions) / nullif(sum(impressions), 0) AS weighted
      FROM performance_snapshots
      WHERE website_id = ${scope.websiteId}::uuid AND organization_id = ${scope.organizationId}::uuid
        AND page_url = '' AND query = '' AND date BETWEEN ${from}::date AND ${to}::date
    `;
    return toTotals(row);
  };

  const pageRows = async (from: string, to: string) =>
    db.$queryRaw<(Raw & { page_url: string; page_id: string | null })[]>`
      SELECT page_url, (array_agg(page_id) FILTER (WHERE page_id IS NOT NULL))[1] AS page_id,
             sum(clicks) AS clicks, sum(impressions) AS impressions, sum(position * impressions) / nullif(sum(impressions), 0) AS weighted
      FROM performance_snapshots
      WHERE website_id = ${scope.websiteId}::uuid AND organization_id = ${scope.organizationId}::uuid
        AND page_url <> '' AND query = '' AND date BETWEEN ${from}::date AND ${to}::date
      GROUP BY page_url
      ORDER BY sum(clicks) DESC, sum(impressions) DESC
      LIMIT 500
    `;

  const [current, previous, series, pagesNow, pagesBefore, queries] = await Promise.all([
    totals(start, end),
    totals(prevStart, prevEnd),
    db.$queryRaw<{ date: Date; clicks: number; impressions: number }[]>`
      SELECT date, sum(clicks)::int AS clicks, sum(impressions)::int AS impressions
      FROM performance_snapshots
      WHERE website_id = ${scope.websiteId}::uuid AND organization_id = ${scope.organizationId}::uuid
        AND page_url = '' AND query = '' AND date BETWEEN ${start}::date AND ${end}::date
      GROUP BY date ORDER BY date
    `,
    pageRows(start, end),
    pageRows(prevStart, prevEnd),
    db.$queryRaw<(Raw & { query: string })[]>`
      SELECT query, sum(clicks) AS clicks, sum(impressions) AS impressions, sum(position * impressions) / nullif(sum(impressions), 0) AS weighted
      FROM performance_snapshots
      WHERE website_id = ${scope.websiteId}::uuid AND organization_id = ${scope.organizationId}::uuid
        AND page_url <> '' AND query <> '' AND date BETWEEN ${start}::date AND ${end}::date
      GROUP BY query ORDER BY sum(clicks) DESC, sum(impressions) DESC LIMIT 25
    `,
  ]);

  const titles = new Map(publishedPages.map((p) => [normalizeUrl(p.publishedUrl!), { id: p.id, title: p.title }]));
  const before = new Map(pagesBefore.map((r) => [r.page_url, toTotals(r)]));
  const pages: PageMetrics[] = pagesNow.map((r) => {
    const t = toTotals(r);
    const prev = before.get(r.page_url);
    const ours = titles.get(normalizeUrl(r.page_url));
    return {
      pageId: r.page_id ?? ours?.id ?? null,
      url: r.page_url,
      title: ours?.title ?? null,
      clicks: t.clicks,
      impressions: t.impressions,
      ctr: t.ctr,
      position: t.position,
      previousClicks: prev?.clicks ?? 0,
      previousImpressions: prev?.impressions ?? 0,
    };
  });

  const recommendations = findPagesToImprove(
    pages,
    publishedPages.map((p) => ({ pageId: p.id, title: p.title, url: p.publishedUrl!, publishedAt: p.publishedAt?.toISOString() ?? null })),
    end,
  );

  // Published pages Search Console hasn't reported on in this period.
  const reported = new Set(pages.filter((p) => p.impressions > 0).map((p) => p.pageId));
  const publishedWithoutData = publishedPages.filter((p) => !reported.has(p.id)).length;

  return {
    website,
    connection,
    days,
    hasData: true as const,
    period: { start, end, previousStart: prevStart, previousEnd: prevEnd },
    totals: current,
    previousTotals: previous,
    series: series.map((s) => ({ date: s.date.toISOString().slice(0, 10), clicks: Number(s.clicks), impressions: Number(s.impressions) })),
    pages: pages.slice(0, 50),
    queries: queries.map((q) => ({ query: q.query, ...toTotals(q) })),
    recommendations,
    publishedPages: publishedPages.length,
    publishedWithoutData,
  };
}

/** Last 28 days of search performance for one of our pages, with its top queries. */
export async function getPagePerformance(ctx: AuthContext, pageId: string) {
  authorize(ctx, "analytics:view");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const db = getDb();
  const page = await db.page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    select: { id: true, websiteId: true, publishedUrl: true, status: true },
  });
  if (!page) throw new NotFoundError("Page");
  if (!page.publishedUrl) return { available: false as const, reason: "not_published" as const };

  const [{ latest }] = await db.$queryRaw<{ latest: Date | null }[]>`
    SELECT max(date) AS latest FROM performance_snapshots WHERE website_id = ${page.websiteId}::uuid AND organization_id = ${ctx.organizationId}::uuid
  `;
  if (!latest) return { available: false as const, reason: "no_sync" as const };
  const end = latest.toISOString().slice(0, 10);
  const start = addDays(end, -27);

  const [totalsRow] = await db.$queryRaw<Raw[]>`
    SELECT sum(clicks) AS clicks, sum(impressions) AS impressions, sum(position * impressions) / nullif(sum(impressions), 0) AS weighted
    FROM performance_snapshots
    WHERE organization_id = ${ctx.organizationId}::uuid AND page_id = ${page.id}::uuid AND query = '' AND date BETWEEN ${start}::date AND ${end}::date
  `;
  const queries = await db.$queryRaw<(Raw & { query: string })[]>`
    SELECT query, sum(clicks) AS clicks, sum(impressions) AS impressions, sum(position * impressions) / nullif(sum(impressions), 0) AS weighted
    FROM performance_snapshots
    WHERE organization_id = ${ctx.organizationId}::uuid AND page_id = ${page.id}::uuid AND query <> '' AND date BETWEEN ${start}::date AND ${end}::date
    GROUP BY query ORDER BY sum(clicks) DESC, sum(impressions) DESC LIMIT 10
  `;
  const totals = toTotals(totalsRow);
  return {
    available: true as const,
    period: { start, end },
    totals,
    hasImpressions: totals.impressions > 0,
    queries: queries.map((q) => ({ query: q.query, ...toTotals(q) })),
  };
}
