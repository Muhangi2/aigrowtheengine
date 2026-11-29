import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { listKeywords } from "@/server/keywords/keyword.service";
import { getWebsite } from "@/server/websites/website.service";
import { AddKeywordForm } from "./_components/add-keyword-form";
import { ImportKeywords } from "./_components/import-keywords";
import { KeywordManager } from "./_components/keyword-manager";
import type { KeywordRow } from "./_components/types";

export const metadata: Metadata = { title: "Keywords" };

export default async function WebsiteKeywordsPage({ params }: PageProps<"/dashboard/websites/[websiteId]/keywords">) {
  const { websiteId } = await params;
  const ctx = await requirePageAuth();
  const website = await orNotFound(getWebsite(ctx, websiteId));
  const keywords = await listKeywords(ctx, website.id);
  const canCreate = can(ctx, "content:create");

  const rows: KeywordRow[] = keywords.map((k) => ({
    id: k.id,
    term: k.term,
    intent: k.intent,
    searchVolume: k.searchVolume,
    difficulty: k.difficulty,
    cpc: k.cpc === null ? null : Number(k.cpc),
    country: k.country,
    opportunityCount: k._count.opportunityLinks,
  }));

  return (
    <div className="space-y-6">
      <BackLink href={`/dashboard/websites/${website.id}`}>{website.name}</BackLink>
      <PageHeader
        title="Keywords"
        description={`Search terms tracked for ${website.domain}. Select keywords to group them into an opportunity.`}
      />

      {canCreate && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Add a keyword</CardTitle>
            </CardHeader>
            <CardContent>
              <AddKeywordForm websiteId={website.id} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Import from CSV</CardTitle>
              <CardDescription>Up to 2,000 keywords per file.</CardDescription>
            </CardHeader>
            <CardContent>
              <ImportKeywords websiteId={website.id} />
            </CardContent>
          </Card>
        </div>
      )}

      <KeywordManager
        websiteId={website.id}
        keywords={rows}
        canCreate={canCreate}
        canDelete={can(ctx, "content:edit")}
      />
    </div>
  );
}
