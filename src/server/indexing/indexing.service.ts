import "server-only";
import { z } from "zod";
import type { IndexInspection, Prisma } from "@/generated/prisma/client";
import type { IndexState } from "@/generated/prisma/enums";
import { getDb } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { diagnoseInspection, indexStateFromVerdict, urlInProperty, type IndexIssue } from "@/lib/indexing/diagnose";
import { isOnSite, pageUrlFor, resolveCanonical } from "@/lib/seo/canonical";
import { indexInspectionRequested } from "@/inngest/events";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { getSearchConsoleAccessToken, markGoogleCredential, type SearchConsoleConfig } from "@/server/google/connection.service";
import { isGoogleApiError } from "@/server/google/errors";
import { inspectUrl } from "@/server/google/search-console.client";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { getWebsite } from "@/server/websites/website.service";
import { enqueueWorkflow, toWorkflowRunDto, type WorkflowActor } from "@/server/workflows/workflow-run.service";

/**
 * Indexation monitoring with Search Console's URL Inspection API.
 *
 * Every live page (published, on the website's own domain) is inspected:
 *   - daily, by a scheduled check per connected website, which inspects
 *     pages never checked first, then the oldest checks; pages that aren't
 *     indexed are re-checked sooner than indexed ones
 *   - on demand, one page at a time, from the page view
 *
 * Each result is stored as an IndexInspection (history) and the latest state
 * is copied onto the page. Results are diagnosed in code (src/lib/indexing).
 *
 * Quota care: Google allows about 2,000 inspections a day per property. A
 * scheduled run inspects at most MAX_INSPECTIONS_PER_RUN pages, manual
 * inspections are rate-limited, and quota errors are retried later.
 */

const PROVIDER = "GOOGLE_SEARCH_CONSOLE";
export const MAX_INSPECTIONS_PER_RUN = 200;
export const INSPECTION_BATCH_SIZE = 20;
/** Days before an indexed page is checked again. */
export const RECHECK_INDEXED_DAYS = 7;
/** Days before a page that isn't indexed (or failed to inspect) is checked again. */
export const RECHECK_PROBLEM_DAYS = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

type InspectablePage = {
  id: string;
  publishedUrl: string | null;
  canonicalUrl: string | null;
  currentVersion: { slug: string | null } | null;
};
type Site = { id: string; baseUrl: string; domain: string; defaultLanguage: string };

/** Where Google should find the page and what canonical it should see. Null when the page isn't live on the site. */
function expectationFor(page: InspectablePage, site: Site) {
  if (!page.publishedUrl || !isOnSite(page.publishedUrl, site.domain)) return null;
  const selfUrl = pageUrlFor({ publishedUrl: page.publishedUrl, slug: page.currentVersion?.slug ?? null }, site);
  return { selfUrl, canonicalUrl: resolveCanonical(selfUrl, page.canonicalUrl).url };
}

const pageSelect = { id: true, publishedUrl: true, canonicalUrl: true, currentVersion: { select: { slug: true } } } as const;

/**
 * Inspects one page and records the result. Google errors that affect the
 * whole connection (expired access, quota, outage) are thrown; a problem
 * with this one URL is recorded as an UNKNOWN result instead.
 */
async function inspectAndRecord(
  organizationId: string,
  site: Site,
  page: InspectablePage,
  google: { accessToken: string; credentialId: string; propertyUrl: string },
  workflowRunId: string | null,
) {
  const expected = expectationFor(page, site);
  if (!expected) throw new ConflictError("Only pages that are live on the website's own domain can be checked.");
  if (!urlInProperty(expected.selfUrl, google.propertyUrl)) {
    throw new ConflictError(`${expected.selfUrl} isn't part of the Search Console property ${google.propertyUrl}.`);
  }

  let record: Omit<Prisma.IndexInspectionUncheckedCreateInput, "organizationId" | "websiteId" | "pageId">;
  try {
    const { indexStatusResult: r, inspectionResultLink } = await inspectUrl(google.accessToken, google.propertyUrl, expected.selfUrl, site.defaultLanguage);
    const lastCrawl = r.lastCrawlTime ? new Date(r.lastCrawlTime) : null;
    record = {
      url: expected.selfUrl,
      propertyUrl: google.propertyUrl,
      workflowRunId,
      state: indexStateFromVerdict(r.verdict),
      verdict: r.verdict ?? null,
      coverageState: r.coverageState ?? null,
      indexingState: r.indexingState ?? null,
      robotsTxtState: r.robotsTxtState ?? null,
      pageFetchState: r.pageFetchState ?? null,
      crawledAs: r.crawledAs ?? null,
      lastCrawlTime: lastCrawl && !Number.isNaN(lastCrawl.getTime()) ? lastCrawl : null,
      googleCanonical: r.googleCanonical ?? null,
      userCanonical: r.userCanonical ?? null,
      expectedCanonical: expected.canonicalUrl,
      sitemaps: (r.sitemap ?? []).slice(0, 20),
      referringUrls: (r.referringUrls ?? []).slice(0, 20),
      inspectionLink: inspectionResultLink,
    };
  } catch (error) {
    if (isGoogleApiError(error) && error.kind === "expired") await markGoogleCredential(google.credentialId, "EXPIRED", error.message);
    if (isGoogleApiError(error) && error.kind === "forbidden") await markGoogleCredential(google.credentialId, "ERROR", error.message);
    // Only a rejected URL is this page's problem; anything else affects every page, so let the caller retry or stop.
    if (!isGoogleApiError(error) || (error.kind !== "bad_request" && error.kind !== "not_found")) throw error;
    record = { url: expected.selfUrl, propertyUrl: google.propertyUrl, workflowRunId, state: "UNKNOWN", expectedCanonical: expected.canonicalUrl, error: error.message.slice(0, 500) };
  }

  const now = new Date();
  const saved = await getDb().$transaction(async (tx) => {
    const inspection = await tx.indexInspection.create({ data: { ...record, organizationId, websiteId: site.id, pageId: page.id } });
    await tx.page.updateMany({ where: { id: page.id, organizationId }, data: { indexState: inspection.state, indexCheckedAt: now } });
    return inspection;
  });
  return saved;
}

async function loadGoogle(organizationId: string, websiteId: string) {
  const { accessToken, credentialId, config } = await getSearchConsoleAccessToken(organizationId, websiteId);
  if (!config.propertyUrl) throw new ConflictError("Choose a Search Console property for this website first.");
  return { accessToken, credentialId, propertyUrl: config.propertyUrl };
}

// --- on demand ---------------------------------------------------------------------------

/** Inspects one page now (synchronous: a single API call). */
export async function inspectPageNow(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:edit");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const page = await getDb().page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    select: { ...pageSelect, website: { select: { id: true, baseUrl: true, domain: true, defaultLanguage: true } } },
  });
  if (!page) throw new NotFoundError("Page");
  if (!expectationFor(page, page.website)) throw new ConflictError("Only pages that are live on the website's own domain can be checked.");
  await enforceRateLimit(ctx, "google.inspect");
  const google = await loadGoogle(ctx.organizationId, page.website.id);
  const inspection = await inspectAndRecord(ctx.organizationId, page.website, page, google, null);
  return { state: inspection.state };
}

/** Queues a check of the website's live pages. */
export async function requestWebsiteIndexCheck(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "websites:manage");
  await enforceRateLimit(ctx, "google.connect");
  const website = await getWebsite(ctx, websiteId);
  return enqueueIndexCheck({ kind: "user", ctx }, ctx.organizationId, website.id, {});
}

/** Shared by manual and scheduled checks. One per website per day when scheduled. */
export async function enqueueIndexCheck(actor: WorkflowActor, organizationId: string, websiteId: string, options: { dateKey?: string }) {
  const credential = await getDb().integrationCredential.findFirst({ where: { websiteId, organizationId, provider: PROVIDER } });
  if (!credential) throw new ConflictError("Connect Google Search Console for this website first.");
  if (credential.status !== "ACTIVE") throw new ConflictError("The Google connection needs attention. Reconnect it on the website page.");
  if (!(credential.config as unknown as SearchConsoleConfig).propertyUrl) throw new ConflictError("Choose a Search Console property for this website first.");
  return enqueueWorkflow(actor, {
    type: "INDEX_INSPECTION",
    websiteId,
    input: { websiteId },
    idempotencyKey: options.dateKey ? `index-check:${websiteId}:${options.dateKey}` : `index-check:${websiteId}`,
    reuseCompleted: false,
    event: (envelope) => indexInspectionRequested.create({ ...envelope, websiteId }),
  });
}

// --- workflow steps ------------------------------------------------------------------------

/** Live pages due for a check, never-checked first, then oldest. Safe as a step result. */
export async function planIndexCheck(organizationId: string, websiteId: string, now = new Date()) {
  const db = getDb();
  const website = await db.website.findFirst({ where: { id: websiteId, organizationId }, select: { id: true, baseUrl: true, domain: true, defaultLanguage: true } });
  if (!website) throw new NotFoundError("Website");
  const credential = await db.integrationCredential.findFirst({ where: { websiteId, organizationId, provider: PROVIDER } });
  const propertyUrl = (credential?.config as unknown as SearchConsoleConfig | undefined)?.propertyUrl;
  if (!propertyUrl) throw new ConflictError("No Search Console property is selected.");

  const indexedBefore = new Date(now.getTime() - RECHECK_INDEXED_DAYS * DAY_MS);
  const problemBefore = new Date(now.getTime() - RECHECK_PROBLEM_DAYS * DAY_MS);
  const candidates = await db.page.findMany({
    where: {
      organizationId,
      websiteId,
      status: "PUBLISHED",
      publishedUrl: { not: null },
      OR: [
        { indexCheckedAt: null },
        { indexState: { in: ["INDEXED", "INDEXED_WITH_ISSUES"] }, indexCheckedAt: { lt: indexedBefore } },
        { indexState: { notIn: ["INDEXED", "INDEXED_WITH_ISSUES"] }, indexCheckedAt: { lt: problemBefore } },
        { indexState: null, indexCheckedAt: { lt: problemBefore } },
      ],
    },
    orderBy: [{ indexCheckedAt: { sort: "asc", nulls: "first" } }, { publishedAt: "desc" }],
    select: pageSelect,
    take: MAX_INSPECTIONS_PER_RUN * 2,
  });
  const due = candidates.filter((p) => {
    const expected = expectationFor(p, website);
    return expected && urlInProperty(expected.selfUrl, propertyUrl);
  });
  const pageIds = due.slice(0, MAX_INSPECTIONS_PER_RUN).map((p) => p.id);
  const batches: string[][] = [];
  for (let i = 0; i < pageIds.length; i += INSPECTION_BATCH_SIZE) batches.push(pageIds.slice(i, i + INSPECTION_BATCH_SIZE));
  return { propertyUrl, batches, skipped: candidates.length - due.length };
}

/**
 * Inspects a batch. Safe to repeat: pages this run already inspected (a
 * retried step) are skipped, so history never gets duplicate rows.
 */
export async function inspectBatch(organizationId: string, websiteId: string, workflowRunId: string, pageIds: string[]) {
  const db = getDb();
  const website = await db.website.findFirst({ where: { id: websiteId, organizationId }, select: { id: true, baseUrl: true, domain: true, defaultLanguage: true } });
  if (!website) throw new NotFoundError("Website");
  const done = new Set(
    (await db.indexInspection.findMany({ where: { organizationId, workflowRunId, pageId: { in: pageIds } }, select: { pageId: true } })).map((i) => i.pageId),
  );
  const pages = await db.page.findMany({ where: { id: { in: pageIds.filter((id) => !done.has(id)) }, organizationId, websiteId }, select: pageSelect });
  const counts: Partial<Record<IndexState, number>> = {};
  if (pages.length === 0) return { inspected: 0, counts };

  const google = await loadGoogle(organizationId, websiteId);
  for (const page of pages) {
    if (!expectationFor(page, website)) continue; // unpublished or moved since planning
    const inspection = await inspectAndRecord(organizationId, website, page, google, workflowRunId);
    counts[inspection.state] = (counts[inspection.state] ?? 0) + 1;
  }
  return { inspected: Object.values(counts).reduce((a, b) => a + (b ?? 0), 0), counts };
}

// --- views ---------------------------------------------------------------------------------

export type InspectionView = {
  id: string;
  state: IndexState;
  url: string;
  coverageState: string | null;
  lastCrawlTime: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  expectedCanonical: string | null;
  sitemaps: string[];
  inspectionLink: string | null;
  error: string | null;
  createdAt: string;
};

function toView(i: IndexInspection): InspectionView {
  return {
    id: i.id,
    state: i.state,
    url: i.url,
    coverageState: i.coverageState,
    lastCrawlTime: i.lastCrawlTime?.toISOString() ?? null,
    googleCanonical: i.googleCanonical,
    userCanonical: i.userCanonical,
    expectedCanonical: i.expectedCanonical,
    sitemaps: i.sitemaps,
    inspectionLink: i.inspectionLink,
    error: i.error,
    createdAt: i.createdAt.toISOString(),
  };
}

/** A page's latest inspection, its diagnosis and recent history. */
export async function getPageIndexing(ctx: AuthContext, pageId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(pageId).success) throw new NotFoundError("Page");
  const db = getDb();
  const page = await db.page.findFirst({
    where: { id: pageId, organizationId: ctx.organizationId },
    select: { ...pageSelect, status: true, website: { select: { id: true, baseUrl: true, domain: true, defaultLanguage: true } } },
  });
  if (!page) throw new NotFoundError("Page");

  const [history, credential] = await Promise.all([
    db.indexInspection.findMany({ where: { pageId: page.id, organizationId: ctx.organizationId }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.integrationCredential.findFirst({ where: { websiteId: page.website.id, organizationId: ctx.organizationId, provider: PROVIDER }, select: { status: true, config: true } }),
  ]);
  const propertyUrl = (credential?.config as unknown as SearchConsoleConfig | undefined)?.propertyUrl ?? null;
  const expected = expectationFor(page, page.website);
  const latest = history[0] ?? null;
  const issues: IndexIssue[] =
    latest && latest.expectedCanonical
      ? diagnoseInspection(latest, { selfUrl: latest.url, canonicalUrl: latest.expectedCanonical })
      : latest
        ? diagnoseInspection(latest, { selfUrl: latest.url, canonicalUrl: latest.url })
        : [];

  let unavailableReason: string | null = null;
  if (!credential) unavailableReason = "Connect Google Search Console on the website page to check indexing.";
  else if (credential.status !== "ACTIVE") unavailableReason = "The Google connection needs attention (see the website page).";
  else if (!propertyUrl) unavailableReason = "Choose a Search Console property on the website page.";
  else if (!expected) unavailableReason = page.publishedUrl ? "The live URL isn't on the website's domain (a staging site?), so Google can't be asked about it." : "Publish the page to check whether Google has indexed it.";
  else if (!urlInProperty(expected.selfUrl, propertyUrl)) unavailableReason = `${expected.selfUrl} isn't part of the Search Console property ${propertyUrl}.`;

  return {
    latest: latest ? toView(latest) : null,
    issues,
    history: history.map(toView),
    canInspect: unavailableReason === null,
    unavailableReason,
  };
}

/** Index coverage for a website's live pages. */
export async function getWebsiteIndexing(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(websiteId).success) throw new NotFoundError("Website");
  const db = getDb();
  const website = await db.website.findFirst({ where: { id: websiteId, organizationId: ctx.organizationId }, select: { id: true, baseUrl: true, domain: true } });
  if (!website) throw new NotFoundError("Website");

  const [pages, latestRun] = await Promise.all([
    db.page.findMany({
      where: { websiteId: website.id, organizationId: ctx.organizationId, status: "PUBLISHED", publishedUrl: { not: null } },
      select: { id: true, title: true, publishedUrl: true, indexState: true, indexCheckedAt: true },
      orderBy: { publishedAt: "desc" },
    }),
    db.workflowRun.findFirst({
      where: { organizationId: ctx.organizationId, websiteId: website.id, type: "INDEX_INSPECTION" },
      orderBy: { createdAt: "desc" },
      select: { id: true, type: true, status: true, progress: true, currentStep: true, attempt: true, errorMessage: true, createdAt: true, startedAt: true, finishedAt: true, website: { select: { id: true, name: true } } },
    }),
  ]);
  const live = pages.filter((p) => isOnSite(p.publishedUrl!, website.domain));
  const counts: Record<IndexState | "UNCHECKED", number> = { INDEXED: 0, INDEXED_WITH_ISSUES: 0, NOT_INDEXED: 0, BLOCKED: 0, UNKNOWN: 0, UNCHECKED: 0 };
  for (const p of live) counts[p.indexState ?? "UNCHECKED"]++;
  const checked = live.map((p) => p.indexCheckedAt).filter((d): d is Date => Boolean(d));

  return {
    livePages: live.length,
    counts,
    problems: live
      .filter((p) => p.indexState && p.indexState !== "INDEXED")
      .map((p) => ({ id: p.id, title: p.title, url: p.publishedUrl!, state: p.indexState!, checkedAt: p.indexCheckedAt?.toISOString() ?? null })),
    lastCheckedAt: checked.length ? new Date(Math.max(...checked.map((d) => d.getTime()))).toISOString() : null,
    latestRun: latestRun ? toWorkflowRunDto(latestRun) : null,
  };
}

/** Websites with an active Search Console connection and a property (for the daily check). */
export async function websitesDueForIndexCheck() {
  const credentials = await getDb().integrationCredential.findMany({
    where: { provider: PROVIDER, status: "ACTIVE", websiteId: { not: null } },
    select: { organizationId: true, websiteId: true, config: true },
  });
  return credentials.filter((c) => (c.config as unknown as SearchConsoleConfig).propertyUrl).map((c) => ({ organizationId: c.organizationId, websiteId: c.websiteId! }));
}
