import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLinkIcon, LightbulbIcon, PencilIcon, SearchIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/shared/back-link";
import { DetailList, TagList } from "@/components/shared/detail-list";
import { PageHeader } from "@/components/shared/page-header";
import { CMS_LABELS, countryLabel, languageLabel } from "@/config/website-options";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { getWebsiteSeoSummary } from "@/server/opportunities/opportunity.service";
import { getWebsite } from "@/server/websites/website.service";
import { getWordPressConnection } from "@/server/wordpress/connection.service";
import { WordPressCard } from "./_components/wordpress-card";
import { Suspense } from "react";
import { getSearchConsoleConnection } from "@/server/google/connection.service";
import { SearchConsoleCard } from "./_components/search-console-card";
import { IndexingSummaryCard } from "./_components/indexing-summary-card";
import { getWebsiteIndexing } from "@/server/indexing/indexing.service";
import { isTerminalStatus } from "@/lib/workflows/labels";
import { WebsiteStatusSelect } from "./_components/website-status-select";

export const metadata: Metadata = { title: "Website" };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export default async function WebsiteDetailsPage({ params }: PageProps<"/dashboard/websites/[websiteId]">) {
  const { websiteId } = await params;
  const ctx = await requirePageAuth();
  const website = await orNotFound(getWebsite(ctx, websiteId));
  const [seo, wordpress, searchConsole, indexing] = await Promise.all([
    getWebsiteSeoSummary(ctx, website.id),
    getWordPressConnection(ctx, website.id),
    getSearchConsoleConnection(ctx, website.id),
    getWebsiteIndexing(ctx, website.id),
  ]);
  const canCreate = can(ctx, "content:create");

  const profileIncomplete =
    !website.businessDescription || !website.targetAudience || website.services.length === 0 || !website.brandVoice;

  return (
    <div className="space-y-6">
      <BackLink href={`/dashboard/clients/${website.clientWorkspace.id}`}>{website.clientWorkspace.name}</BackLink>
      <PageHeader
        title={website.name}
        description={website.domain}
        actions={
          <>
            <Button
              variant="outline"
              render={<a href={website.baseUrl} target="_blank" rel="noopener noreferrer" />}
              nativeButton={false}
            >
              Visit site
              <ExternalLinkIcon data-icon="inline-end" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </Button>
            {can(ctx, "websites:manage") && <WebsiteStatusSelect websiteId={website.id} status={website.status} />}
            {can(ctx, "websites:manage") && (
              <Button render={<Link href={`/dashboard/websites/${website.id}/edit`} />} nativeButton={false}>
                <PencilIcon data-icon="inline-start" aria-hidden />
                Edit
              </Button>
            )}
          </>
        }
      />

      {profileIncomplete && (
        <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          The business and brand profile is incomplete. Filling it in gives better keyword ideas and content later.
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>SEO</CardTitle>
          <CardDescription>
            {seo.keywords} keywords · {seo.opportunities} opportunities ({seo.active} active)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" render={<Link href={`/dashboard/websites/${website.id}/keywords`} />} nativeButton={false}>
            <SearchIcon data-icon="inline-start" aria-hidden />
            Keywords
          </Button>
          <Button variant="outline" render={<Link href={`/dashboard/opportunities?website=${website.id}`} />} nativeButton={false}>
            <LightbulbIcon data-icon="inline-start" aria-hidden />
            Opportunities
          </Button>
          {canCreate && (
            <>
              <Button render={<Link href={`/dashboard/websites/${website.id}/opportunities/new`} />} nativeButton={false}>
                New opportunity
              </Button>
              <Button
                variant="outline"
                render={<Link href={`/dashboard/websites/${website.id}/opportunities/combinations`} />}
                nativeButton={false}
              >
                Service + Location pages
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      <WordPressCard websiteId={website.id} baseUrl={website.baseUrl} connection={wordpress} canManage={can(ctx, "websites:manage")} />

      {/* Reads ?searchConsole= after the Google redirect, so it needs a Suspense boundary. */}
      <Suspense fallback={null}>
        <SearchConsoleCard websiteId={website.id} connection={searchConsole} canManage={can(ctx, "websites:manage")} />
      </Suspense>

      <IndexingSummaryCard
        websiteId={website.id}
        livePages={indexing.livePages}
        counts={indexing.counts}
        problems={indexing.problems}
        lastCheckedAt={indexing.lastCheckedAt}
        activeRunId={indexing.latestRun && !isTerminalStatus(indexing.latestRun.status) ? indexing.latestRun.id : null}
        canManage={can(ctx, "websites:manage")}
        available={searchConsole.connected && searchConsole.status === "ACTIVE" && Boolean(searchConsole.propertyUrl)}
      />

      <Card>
        <CardHeader>
          <CardTitle>Website</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            items={[
              { label: "Address", value: website.baseUrl },
              { label: "CMS", value: <Badge variant="outline">{CMS_LABELS[website.platform]}</Badge> },
              { label: "Preferred language", value: languageLabel(website.defaultLanguage) },
              { label: "Primary market", value: countryLabel(website.defaultCountry) },
              { label: "Business", value: website.clientWorkspace.name },
              { label: "Added", value: dateFormat.format(website.createdAt) },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Business</CardTitle>
          <CardDescription>Used to guide keyword research and content.</CardDescription>
        </CardHeader>
        <CardContent>
          <DetailList
            items={[
              { label: "Industry", value: website.industry },
              { label: "Business description", value: website.businessDescription, wide: true },
              { label: "Target audience", value: website.targetAudience, wide: true },
              { label: "Services", value: website.services.length ? <TagList items={website.services} /> : null },
              {
                label: "Target locations",
                value: website.targetLocations.length ? <TagList items={website.targetLocations} /> : null,
              },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Brand</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            items={[
              { label: "Brand voice", value: website.brandVoice, wide: true },
              {
                label: "Approved facts",
                value: website.approvedFacts.length ? (
                  <ul className="list-disc space-y-1 pl-5">
                    {website.approvedFacts.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                ) : null,
                wide: true,
              },
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}
