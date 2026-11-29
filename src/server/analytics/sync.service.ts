import "server-only";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { getDb } from "@/lib/db";
import { ConflictError } from "@/lib/errors";
import { chunkRange, syncRange } from "@/lib/analytics/dates";
import { normalizeKeyword } from "@/lib/keywords/normalize";
import { normalizeUrl } from "@/lib/quality/text";
import { seoSyncRequested } from "@/inngest/events";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { getSearchConsoleAccessToken, markGoogleCredential, type SearchConsoleConfig } from "@/server/google/connection.service";
import { isGoogleApiError } from "@/server/google/errors";
import { MAX_ROWS_PER_REQUEST, querySearchAnalytics, type AnalyticsRow } from "@/server/google/search-console.client";
import { getWebsite } from "@/server/websites/website.service";
import { enqueueWorkflow, type WorkflowActor } from "@/server/workflows/workflow-run.service";

/**
 * Imports Search Console performance into performance_snapshots.
 *
 * Granularities stored per day:
 *   site totals   page_url = "", query = ""
 *   per page      page_url = URL, query = ""
 *   page + query  page_url = URL, query = text (top rows only; Google omits
 *                 anonymised queries, so these never add up to the totals)
 *
 * Rows are upserted on (website, source, date, page_url, query), so running
 * a sync again (or retrying a step) updates rows instead of duplicating them.
 *
 * Quota care: few, large requests (up to 25,000 rows), a cap on page+query
 * rows per chunk, one sync per organisation at a time, a minimum interval
 * between manual syncs, and 429/quota errors retried later with backoff.
 */

const PROVIDER = "GOOGLE_SEARCH_CONSOLE";
export const MIN_MANUAL_SYNC_INTERVAL_MS = 15 * 60 * 1000;
/** Pages of 25k page rows fetched per chunk before stopping (quota guard). */
const MAX_PAGE_REQUESTS_PER_CHUNK = 4;

export async function requestSearchConsoleSync(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "websites:manage");
  await enforceRateLimit(ctx, "google.connect");
  const website = await getWebsite(ctx, websiteId);
  return enqueueSync({ kind: "user", ctx }, ctx.organizationId, website.id, { manual: true });
}

/** Shared by manual and scheduled syncs. */
export async function enqueueSync(actor: WorkflowActor, organizationId: string, websiteId: string, options: { manual: boolean; dateKey?: string }) {
  const db = getDb();
  const credential = await db.integrationCredential.findFirst({ where: { websiteId, organizationId, provider: PROVIDER } });
  if (!credential) throw new ConflictError("Connect Google Search Console for this website first.");
  if (credential.status !== "ACTIVE") throw new ConflictError("The Google connection needs attention. Reconnect it on the website page.");
  const config = credential.config as unknown as SearchConsoleConfig;
  if (!config.propertyUrl) throw new ConflictError("Choose a Search Console property for this website first.");

  if (options.manual && config.lastSyncStartedAt && Date.now() - Date.parse(config.lastSyncStartedAt) < MIN_MANUAL_SYNC_INTERVAL_MS) {
    throw new ConflictError("A sync ran in the last 15 minutes. Search Console data only updates daily, so try again later.");
  }

  const result = await enqueueWorkflow(actor, {
    type: "PERFORMANCE_SYNC",
    websiteId,
    input: { websiteId, propertyUrl: config.propertyUrl },
    idempotencyKey: options.dateKey ? `gsc-sync:${websiteId}:${options.dateKey}` : `gsc-sync:${websiteId}`,
    reuseCompleted: false,
    event: (envelope) => seoSyncRequested.create({ ...envelope, websiteId }),
  });
  if (!result.deduplicated) {
    await db.integrationCredential.update({ where: { id: credential.id }, data: { config: { ...config, lastSyncStartedAt: new Date().toISOString() } } });
  }
  return result;
}

// --- workflow steps --------------------------------------------------------------------

/** What to sync. No secrets, safe as a step result. */
export async function planSync(organizationId: string, websiteId: string) {
  const credential = await getDb().integrationCredential.findFirst({ where: { websiteId, organizationId, provider: PROVIDER } });
  if (!credential) throw new ConflictError("Google Search Console isn't connected for this website.");
  const config = credential.config as unknown as SearchConsoleConfig;
  if (!config.propertyUrl) throw new ConflictError("No Search Console property is selected.");
  const range = syncRange(config.dataThrough);
  return { propertyUrl: config.propertyUrl, range, chunks: range ? chunkRange(range) : [] };
}

type SnapshotRow = { date: string; pageUrl: string; query: string; clicks: number; impressions: number; ctr: number; position: number };

/** Fetches and stores one date chunk. Safe to repeat. */
export async function syncChunk(organizationId: string, websiteId: string, propertyUrl: string, chunk: { start: string; end: string }) {
  const { accessToken, credentialId } = await getSearchConsoleAccessToken(organizationId, websiteId);
  let requests = 0;
  const fetchAll = async (dimensions: ("date" | "page" | "query")[], maxRequests: number) => {
    const rows: AnalyticsRow[] = [];
    for (let i = 0; i < maxRequests; i++) {
      requests++;
      const page = await querySearchAnalytics(accessToken, propertyUrl, { startDate: chunk.start, endDate: chunk.end, dimensions, startRow: i * MAX_ROWS_PER_REQUEST });
      rows.push(...page);
      if (page.length < MAX_ROWS_PER_REQUEST) break;
    }
    return rows;
  };

  try {
    const [totals, pages, pageQueries] = [await fetchAll(["date"], 1), await fetchAll(["date", "page"], MAX_PAGE_REQUESTS_PER_CHUNK), await fetchAll(["date", "page", "query"], 1)];
    const rows: SnapshotRow[] = [
      ...totals.map((r) => ({ date: r.keys[0], pageUrl: "", query: "", ...metrics(r) })),
      ...pages.map((r) => ({ date: r.keys[0], pageUrl: r.keys[1], query: "", ...metrics(r) })),
      ...pageQueries.map((r) => ({ date: r.keys[0], pageUrl: r.keys[1], query: r.keys[2].slice(0, 500), ...metrics(r) })),
    ];
    const stored = await upsertSnapshots(organizationId, websiteId, rows);
    return { rows: stored, requests };
  } catch (error) {
    if (isGoogleApiError(error) && error.kind === "forbidden") await markGoogleCredential(credentialId, "ERROR", error.message);
    if (isGoogleApiError(error) && error.kind === "expired") await markGoogleCredential(credentialId, "EXPIRED", error.message);
    throw error;
  }
}

const metrics = (r: AnalyticsRow) => ({ clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position });

/** Upserts rows, linking them to our pages (by URL) and keywords (by query). */
async function upsertSnapshots(organizationId: string, websiteId: string, rows: SnapshotRow[]) {
  if (rows.length === 0) return 0;
  const db = getDb();
  const [pages, keywords] = await Promise.all([
    db.page.findMany({ where: { websiteId, organizationId, publishedUrl: { not: null } }, select: { id: true, publishedUrl: true } }),
    db.keyword.findMany({ where: { websiteId, organizationId }, select: { id: true, normalizedTerm: true } }),
  ]);
  const pageByUrl = new Map(pages.map((p) => [normalizeUrl(p.publishedUrl!), p.id]));
  const keywordByTerm = new Map(keywords.map((k) => [k.normalizedTerm, k.id]));

  const BATCH = 1000;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    await db.$executeRaw`
      INSERT INTO performance_snapshots (id, organization_id, website_id, page_id, keyword_id, source, date, page_url, query, clicks, impressions, ctr, position, created_at, updated_at)
      SELECT gen_random_uuid(), ${organizationId}::uuid, ${websiteId}::uuid, r.page_id, r.keyword_id, 'SEARCH_CONSOLE', r.date, r.page_url, r.query, r.clicks, r.impressions, r.ctr, r.position, now(), now()
      FROM unnest(
        ${batch.map((r) => (r.pageUrl ? pageByUrl.get(normalizeUrl(r.pageUrl)) ?? null : null))}::uuid[],
        ${batch.map((r) => (r.query ? keywordByTerm.get(normalizeKeyword(r.query)) ?? null : null))}::uuid[],
        ${batch.map((r) => r.date)}::date[],
        ${batch.map((r) => r.pageUrl)}::text[],
        ${batch.map((r) => r.query)}::text[],
        ${batch.map((r) => Math.round(r.clicks))}::int[],
        ${batch.map((r) => Math.round(r.impressions))}::int[],
        ${batch.map((r) => r.ctr)}::float8[],
        ${batch.map((r) => r.position)}::float8[]
      ) AS r(page_id, keyword_id, date, page_url, query, clicks, impressions, ctr, position)
      ON CONFLICT (website_id, source, date, page_url, query) DO UPDATE SET
        clicks = EXCLUDED.clicks,
        impressions = EXCLUDED.impressions,
        ctr = EXCLUDED.ctr,
        position = EXCLUDED.position,
        page_id = EXCLUDED.page_id,
        keyword_id = EXCLUDED.keyword_id,
        updated_at = now()
    `;
  }
  return rows.length;
}

export async function finishSync(organizationId: string, websiteId: string, result: { dataThrough: string | null; rows: number }) {
  const db = getDb();
  // Link rows imported before their page was published (or whose URL was matched later).
  await db.$executeRaw`
    UPDATE performance_snapshots s SET page_id = p.id, updated_at = now()
    FROM pages p
    WHERE s.website_id = ${websiteId}::uuid AND s.organization_id = ${organizationId}::uuid AND s.page_id IS NULL AND s.page_url <> ''
      AND p.website_id = s.website_id AND p.published_url IS NOT NULL
      AND lower(regexp_replace(regexp_replace(s.page_url, '^https?://(www\.)?', ''), '/+$', ''))
        = lower(regexp_replace(regexp_replace(p.published_url, '^https?://(www\.)?', ''), '/+$', ''))
  `;
  const credential = await db.integrationCredential.findFirst({ where: { websiteId, organizationId, provider: PROVIDER } });
  if (!credential) return;
  const config = credential.config as unknown as SearchConsoleConfig;
  await db.integrationCredential.update({
    where: { id: credential.id },
    data: {
      lastUsedAt: new Date(),
      lastError: null,
      config: {
        ...config,
        lastSyncedAt: new Date().toISOString(),
        lastSyncRows: result.rows,
        ...(result.dataThrough ? { dataThrough: result.dataThrough } : {}),
      },
    },
  });
}

/** Websites ready for the daily scheduled sync. */
export async function websitesDueForSync() {
  const credentials = await getDb().integrationCredential.findMany({
    where: { provider: PROVIDER, status: "ACTIVE", websiteId: { not: null } },
    select: { organizationId: true, websiteId: true, config: true },
  });
  return credentials.filter((c) => (c.config as unknown as SearchConsoleConfig).propertyUrl).map((c) => ({ organizationId: c.organizationId, websiteId: c.websiteId! }));
}
