import type { Metadata } from "next";
import Link from "next/link";
import { FileTextIcon, InfoIcon, MessageSquareWarningIcon } from "@/components/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArticlePreview, SearchPreview } from "@/components/content/page-preview";
import { PageStatusBadge } from "@/components/content/page-status-badge";
import { BackLink } from "@/components/shared/back-link";
import { DetailList } from "@/components/shared/detail-list";
import { EmptyState } from "@/components/shared/empty-state";
import { LiveRefresh } from "@/components/shared/live-refresh";
import { PAGE_STATUS_DESCRIPTIONS, isPageBusy } from "@/lib/pages/lifecycle";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { readStoredGeneration } from "@/server/content/stored-version";
import { orNotFound } from "@/server/http/page-helpers";
import { versionToDocument } from "@/server/pages/page-editor.service";
import { getPageWithVersion } from "@/server/pages/page.service";
import { publishBlockers } from "@/server/pages/publish-policy";
import { getPublishingStatus } from "@/server/wordpress/publish.service";
import { PublishingCard } from "./_components/publishing-card";
import { getPagePerformance } from "@/server/analytics/analytics.service";
import { SearchPerformanceCard } from "./_components/search-performance-card";
import { getPageLinks } from "@/server/linking/linking.service";
import { isPageEditable } from "@/lib/pages/lifecycle";
import { InternalLinksCard, type LinkItem } from "./_components/internal-links-card";
import { QualityReportCard } from "@/components/quality/quality-report-card";
import { readQualityReport } from "@/server/quality/quality.service";
import { RerunChecksButton } from "./_components/rerun-checks-button";
import { ReviewActions } from "./_components/review-actions";
import { VersionHistory } from "./_components/version-history";
import { EntitiesCard } from "@/components/seo/entities-card";
import { getCanonicalOverview } from "@/server/seo/canonical.service";
import { CanonicalCard } from "./_components/canonical-card";
import { IndexingCard } from "./_components/indexing-card";
import { getPageIndexing } from "@/server/indexing/indexing.service";
import { loadPageSeoContext, pageStructuredData } from "@/server/seo/page-seo-context";

export const metadata: Metadata = { title: "Page" };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const numberFormat = new Intl.NumberFormat("en");
const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: 4 });

export default async function PageView({ params, searchParams }: PageProps<"/dashboard/pages/[pageId]">) {
  const [{ pageId }, query] = await Promise.all([params, searchParams]);
  const ctx = await requirePageAuth();
  const requested = typeof query.version === "string" ? Number.parseInt(query.version, 10) : undefined;
  const { page, version, isCurrent } = await orNotFound(
    getPageWithVersion(ctx, pageId, Number.isFinite(requested) ? requested : undefined),
  );
  const stored = version ? readStoredGeneration(version.outline) : null;
  const doc = version ? versionToDocument(version) : null;
  const quality = version ? readQualityReport(version.qualityReport) : null;
  const publishing = await getPublishingStatus(ctx, page.id);
  const seo = version ? await loadPageSeoContext(ctx.organizationId, version.id) : null;
  const structuredData = seo ? pageStructuredData(seo) : [];
  const canonical = version ? await getCanonicalOverview(ctx, page.id) : null;
  const indexing = page.publishedUrl ? await getPageIndexing(ctx, page.id) : null;
  const links = version ? await getPageLinks(ctx, page.id) : null;
  const performance = page.publishedUrl && can(ctx, "analytics:view") ? await getPagePerformance(ctx, page.id) : null;
  type RawLink = NonNullable<typeof links>["applied"][number] & { linkable?: boolean };
  const toItem = (l: RawLink, side: "target" | "source"): LinkItem => {
    const other = side === "target" ? l.targetPage : l.sourcePage;
    return {
      id: l.id,
      anchorText: l.anchorText,
      context: l.context,
      score: l.score,
      reasons: l.reasons,
      linkable: l.linkable ?? l.status === "APPLIED",
      page: { id: other.id, title: other.title, live: side === "target" ? Boolean(l.targetPage.publishedUrl) : other.status === "PUBLISHED" },
    };
  };
  const currentQuality = page.versions.length ? (isCurrent ? version?.qualityStatus ?? null : null) : null;
  const blockers = publishBlockers({
    status: page.status,
    currentVersionId: page.currentVersionId,
    approvedVersionId: page.approvedVersionId,
    currentVersion: page.currentVersionId ? { qualityStatus: currentQuality } : null,
  });
  const publishBlockedReason = !isCurrent
    ? "Open the current version to publish."
    : publishing.connection && publishing.connection.status !== "ACTIVE"
      ? "The WordPress connection needs attention (see the website page)."
      : blockers[0] ?? null;
  const opportunity = page.opportunities[0];
  const approver = page.approvedBy?.name ?? page.approvedBy?.email;
  const approvedNumber = page.versions.find((v) => v.id === page.approvedVersionId)?.versionNumber;

  return (
    <div className="space-y-6">
      <LiveRefresh active={isPageBusy(page.status)} />
      <BackLink href={opportunity ? `/dashboard/opportunities/${opportunity.id}` : "/dashboard/pages"}>
        {opportunity ? opportunity.title : "Pages"}
      </BackLink>

      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{page.title}</h1>
              <PageStatusBadge status={page.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              {page.website.name} · {page.website.domain}
            </p>
          </div>
        </div>

        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {PAGE_STATUS_DESCRIPTIONS[page.status]}
            {page.approvedVersionId && approver && (
              <> Version {approvedNumber} was approved by {approver}{page.approvedAt ? ` on ${dateFormat.format(page.approvedAt)}` : ""}.</>
            )}
          </span>
        </p>

        {page.status === "FAILED" && page.statusMessage && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {page.statusMessage}
          </p>
        )}
        {page.reviewNote && page.status === "DRAFT" && (
          <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm">
            <MessageSquareWarningIcon className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
            <p>
              <span className="font-medium">Changes requested: </span>
              {page.reviewNote}
            </p>
          </div>
        )}

        {version && isCurrent && (
          <ReviewActions
            pageId={page.id}
            versionId={version.id}
            status={page.status}
            qualityBlocked={quality?.status === "blocked"}
            failedChecks={quality?.failed.map((c) => c.label) ?? []}
            permissions={{ edit: can(ctx, "content:edit"), submit: can(ctx, "content:submit"), approve: can(ctx, "content:approve") }}
          />
        )}
        {version && !isCurrent && (
          <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            You&apos;re viewing version {version.versionNumber}, an older version.{" "}
            <Link href={`/dashboard/pages/${page.id}`} className="font-medium underline underline-offset-4">
              View the current version
            </Link>
          </p>
        )}
      </div>

      {!version || !doc ? (
        <EmptyState icon={FileTextIcon} title="No content yet" description="Generate the page from its opportunity." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Search appearance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <SearchPreview doc={doc} baseUrl={page.website.baseUrl} />
                <DetailList
                  items={[
                    { label: `SEO title · ${doc.seoTitle.length} chars`, value: doc.seoTitle },
                    { label: "URL slug", value: doc.slug ? <span className="font-mono">/{doc.slug}</span> : null },
                    { label: `Meta description · ${doc.metaDescription.length} chars`, value: doc.metaDescription, wide: true },
                  ]}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Page preview</CardTitle>
                <CardDescription>
                  Version {version.versionNumber}
                  {version.wordCount ? ` · about ${numberFormat.format(version.wordCount)} words` : ""}. Highlighted ⚠ ADD
                  items need real information.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ArticlePreview doc={doc} className="py-2" />
              </CardContent>
            </Card>

            {seo && <EntitiesCard entities={seo.entities} />}

            {structuredData.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Structured data</CardTitle>
                  <CardDescription>
                    JSON-LD sent with the page when it&apos;s published. Built from the page content, business profile and entities, so it
                    always matches the page.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {structuredData.map((item, i) => (
                    <details key={i} className="rounded-lg border">
                      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm font-medium">
                        {item.type}
                        <span className="text-xs font-normal text-muted-foreground">{item.origin === "built" ? "Built from page" : "Written by AI"}</span>
                      </summary>
                      <pre className="overflow-x-auto border-t bg-muted/40 p-3 text-xs">{JSON.stringify(item.jsonLd, null, 2)}</pre>
                    </details>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          <div className="space-y-4">
            {version && (
              <PublishingCard
                pageId={page.id}
                websiteId={page.website.id}
                versionId={page.currentVersionId}
                connection={publishing.connection}
                isLive={page.externalStatus === "publish"}
                publishedUrl={page.publishedUrl}
                editUrl={publishing.editUrl}
                canPublish={can(ctx, "content:publish")}
                blockedReason={publishBlockedReason}
                latestRun={publishing.latestRun}
                records={publishing.records.map((r) => ({
                  id: r.id,
                  action: r.action,
                  status: r.status,
                  externalUrl: r.externalUrl,
                  errorMessage: r.errorMessage,
                  createdAt: r.createdAt.toISOString(),
                  versionNumber: r.pageVersion.versionNumber,
                  by: r.publishedBy?.name ?? r.publishedBy?.email ?? null,
                }))}
              />
            )}

            {canonical && isCurrent && <CanonicalCard {...canonical} canEdit={can(ctx, "content:edit")} />}

            {indexing && <IndexingCard pageId={page.id} {...indexing} canEdit={can(ctx, "content:edit")} />}

            {performance && <SearchPerformanceCard data={performance} />}

            {links && isCurrent && (
              <InternalLinksCard
                pageId={page.id}
                baseVersionId={links.currentVersionId}
                canEdit={can(ctx, "content:edit")}
                editable={isPageEditable(page.status)}
                limit={links.limit}
                suggestions={links.suggestions.map((l) => toItem(l, "target"))}
                applied={links.applied.map((l) => toItem(l, "target"))}
                broken={links.broken.map((l) => toItem(l, "target"))}
                rejected={links.rejected.map((l) => toItem(l, "target"))}
                inbound={links.inbound.map((l) => toItem(l, "source"))}
              />
            )}

            <QualityReportCard
              report={quality}
              action={isCurrent ? <RerunChecksButton pageId={page.id} /> : undefined}
            />

            <Card>
              <CardHeader>
                <CardTitle>Versions</CardTitle>
                <CardDescription>Every save keeps the previous version.</CardDescription>
              </CardHeader>
              <CardContent>
                <VersionHistory
                  pageId={page.id}
                  selectedId={version.id}
                  currentId={page.currentVersionId}
                  approvedId={page.approvedVersionId}
                  publishedId={page.publishedVersionId}
                  canRestore={can(ctx, "content:edit") && !isPageBusy(page.status)}
                  versions={page.versions.map((v) => ({
                    id: v.id,
                    versionNumber: v.versionNumber,
                    source: v.source,
                    createdAt: v.createdAt.toISOString(),
                    author: v.createdBy?.name ?? v.createdBy?.email ?? null,
                    changeSummary: v.changeSummary,
                  }))}
                />
              </CardContent>
            </Card>

            {stored && (
              <Card>
                <CardHeader>
                  <CardTitle>Suggested internal links</CardTitle>
                </CardHeader>
                <CardContent>
                  {stored.internalLinks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None suggested.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {stored.internalLinks.map((link, i) => (
                        <li key={i}>
                          <span className="font-medium">&ldquo;{link.anchorText}&rdquo;</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            → {link.targetUrl} · {link.placement}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}

            {stored && (
              <Card>
                <CardHeader>
                  <CardTitle>Sources</CardTitle>
                </CardHeader>
                <CardContent>
                  {stored.sources.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No research sources were provided for this page.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {stored.sources.map((source) => (
                        <li key={source.url}>
                          <a href={source.url} target="_blank" rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">
                            {source.title}
                          </a>
                          <span className="block text-xs text-muted-foreground">{source.usedFor}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}

            {stored?.generation && (
              <Card>
                <CardHeader>
                  <CardTitle>Generation</CardTitle>
                </CardHeader>
                <CardContent>
                  <DetailList
                    className="sm:grid-cols-1"
                    items={[
                      { label: "Model", value: stored.generation.model },
                      { label: "Prompt", value: stored.generation.promptVersion },
                      { label: "Tokens", value: numberFormat.format(stored.generation.usage.totalTokens) },
                      {
                        label: "Estimated cost",
                        value: stored.generation.costUsd === null ? "Unknown for this model" : money.format(stored.generation.costUsd),
                      },
                    ]}
                  />
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
