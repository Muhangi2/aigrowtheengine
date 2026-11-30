import "server-only";
import { GoogleApiError } from "./errors";
import { googleTransport } from "./transport";

/**
 * Search Console API (webmasters v3): property list and Search Analytics.
 *
 * Quotas (per Google's documentation): Search Analytics allows a limited
 * number of queries per minute per site and per user, and a daily limit per
 * project. We keep requests few and large (up to 25,000 rows each), cap the
 * rows per sync, and treat 429 as "retry later" with backoff.
 *
 * URL Inspection (searchconsole v1) is limited per property to about 2,000
 * inspections a day and 600 a minute; callers cap how many they run.
 */

const API = "https://www.googleapis.com/webmasters/v3";
export const MAX_ROWS_PER_REQUEST = 25_000;

export type SearchConsoleSite = { siteUrl: string; permissionLevel: "siteOwner" | "siteFullUser" | "siteRestrictedUser" | "siteUnverifiedUser" | string };

export type AnalyticsRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

export type AnalyticsQuery = {
  startDate: string; // YYYY-MM-DD
  endDate: string;
  dimensions: ("date" | "page" | "query")[];
  rowLimit?: number;
  startRow?: number;
};

async function call<T>(accessToken: string, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let response: Response;
  const url = path.startsWith("https://") ? path : `${API}${path}`;
  try {
    response = await googleTransport.fetch(url, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new GoogleApiError("timeout", "Search Console didn't respond in time.", { cause: error });
    }
    throw new GoogleApiError("unavailable", "Couldn't reach Search Console.", { cause: error });
  }
  const json = (await response.json().catch(() => null)) as (T & { error?: { message?: string; status?: string } }) | null;
  if (response.ok && json) return json;

  const message = json?.error?.message ?? `HTTP ${response.status}`;
  if (response.status === 401) throw new GoogleApiError("expired", "Google access has expired. Reconnect Google Search Console.", { status: 401 });
  if (response.status === 403) {
    // Quota errors also come as 403 with a rate/quota reason.
    if (/quota|rate/i.test(message)) throw new GoogleApiError("quota", "Search Console's usage limit was reached. The sync will retry later.", { status: 403 });
    throw new GoogleApiError("forbidden", `The connected Google account doesn't have access to this Search Console property (${message}).`, { status: 403 });
  }
  if (response.status === 429) throw new GoogleApiError("quota", "Search Console's usage limit was reached. The sync will retry later.", { status: 429 });
  if (response.status === 404) throw new GoogleApiError("not_found", `Search Console property not found (${message}).`, { status: 404 });
  if (response.status >= 500) throw new GoogleApiError("unavailable", `Search Console had an error (${message}).`, { status: response.status });
  throw new GoogleApiError("bad_request", `Search Console rejected the request: ${message}`, { status: response.status });
}

export async function listSites(accessToken: string): Promise<SearchConsoleSite[]> {
  const result = await call<{ siteEntry?: SearchConsoleSite[] }>(accessToken, "GET", "/sites");
  return result.siteEntry ?? [];
}

/** One page of Search Analytics rows. */
export async function querySearchAnalytics(accessToken: string, siteUrl: string, query: AnalyticsQuery): Promise<AnalyticsRow[]> {
  const result = await call<{ rows?: AnalyticsRow[] }>(accessToken, "POST", `/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
    startDate: query.startDate,
    endDate: query.endDate,
    dimensions: query.dimensions,
    type: "web",
    // Final data only, so stored numbers don't change after the fact.
    dataState: "final",
    rowLimit: Math.min(query.rowLimit ?? MAX_ROWS_PER_REQUEST, MAX_ROWS_PER_REQUEST),
    startRow: query.startRow ?? 0,
  });
  return result.rows ?? [];
}

// --- URL Inspection ---------------------------------------------------------------------

const INSPECT_URL = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";

/** The part of Google's inspection result we use. Every field is optional: Google omits unknowns. */
export type IndexStatusResult = {
  verdict?: "VERDICT_UNSPECIFIED" | "PASS" | "PARTIAL" | "FAIL" | "NEUTRAL" | string;
  coverageState?: string;
  robotsTxtState?: string;
  indexingState?: string;
  lastCrawlTime?: string;
  pageFetchState?: string;
  googleCanonical?: string;
  userCanonical?: string;
  sitemap?: string[];
  referringUrls?: string[];
  crawledAs?: string;
};

export type UrlInspection = { indexStatusResult: IndexStatusResult; inspectionResultLink: string | null };

/** Inspects one URL. The URL must belong to the property. */
export async function inspectUrl(accessToken: string, propertyUrl: string, url: string, languageCode = "en"): Promise<UrlInspection> {
  const result = await call<{ inspectionResult?: { inspectionResultLink?: string; indexStatusResult?: IndexStatusResult } }>(accessToken, "POST", INSPECT_URL, {
    inspectionUrl: url,
    siteUrl: propertyUrl,
    languageCode,
  });
  return {
    indexStatusResult: result.inspectionResult?.indexStatusResult ?? {},
    inspectionResultLink: result.inspectionResult?.inspectionResultLink ?? null,
  };
}
