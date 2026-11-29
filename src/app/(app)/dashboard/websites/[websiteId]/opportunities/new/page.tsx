import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { listKeywords } from "@/server/keywords/keyword.service";
import { getWebsite } from "@/server/websites/website.service";
import { newOpportunityValues } from "../../../../opportunities/_components/form-values";
import { OpportunityForm } from "../../../../opportunities/_components/opportunity-form";

export const metadata: Metadata = { title: "New opportunity" };

export default async function NewOpportunityPage({
  params,
  searchParams,
}: PageProps<"/dashboard/websites/[websiteId]/opportunities/new">) {
  const [{ websiteId }, query] = await Promise.all([params, searchParams]);
  const ctx = await requirePageAuth();
  const website = await orNotFound(getWebsite(ctx, websiteId));

  if (!can(ctx, "content:create")) {
    return <AccessDenied message="Editors, admins and owners can create opportunities." />;
  }

  const keywords = await listKeywords(ctx, website.id);
  // Pre-select keywords chosen on the keywords page, ignoring any that aren't this website's.
  const requested = typeof query.keywords === "string" ? query.keywords.split(",") : [];
  const known = new Set(keywords.map((k) => k.id));
  const preselected = requested.filter((id) => known.has(id)).slice(0, 50);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href={`/dashboard/websites/${website.id}`}>{website.name}</BackLink>
      <PageHeader title="New opportunity" description={`Propose a page for ${website.domain}.`} />
      <OpportunityForm
        mode="create"
        website={{ id: website.id, name: website.name, services: website.services, targetLocations: website.targetLocations }}
        keywords={keywords.map((k) => ({ id: k.id, term: k.term, searchVolume: k.searchVolume, difficulty: k.difficulty }))}
        initialValues={newOpportunityValues({
          targetAudience: website.targetAudience,
          keywordIds: preselected,
          templateKey: typeof query.template === "string" ? query.template : undefined,
        })}
        canPrioritize={can(ctx, "content:approve")}
      />
    </div>
  );
}
