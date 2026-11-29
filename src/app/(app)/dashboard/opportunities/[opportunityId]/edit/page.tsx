import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { isEditableStatus } from "@/lib/opportunities/status";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { listKeywords } from "@/server/keywords/keyword.service";
import { getOpportunity } from "@/server/opportunities/opportunity.service";
import { getWebsite } from "@/server/websites/website.service";
import { opportunityToFormValues } from "../../_components/form-values";
import { OpportunityForm } from "../../_components/opportunity-form";

export const metadata: Metadata = { title: "Edit opportunity" };

export default async function EditOpportunityPage({ params }: PageProps<"/dashboard/opportunities/[opportunityId]/edit">) {
  const { opportunityId } = await params;
  const ctx = await requirePageAuth();
  const opportunity = await orNotFound(getOpportunity(ctx, opportunityId));

  const back = <BackLink href={`/dashboard/opportunities/${opportunity.id}`}>{opportunity.title}</BackLink>;
  if (!can(ctx, "content:edit")) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {back}
        <AccessDenied message="Editors, admins and owners can edit opportunities." />
      </div>
    );
  }
  if (!isEditableStatus(opportunity.status)) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {back}
        <AccessDenied message="Completed opportunities can't be edited. Reopen it first." />
      </div>
    );
  }

  const [website, keywords] = await Promise.all([
    getWebsite(ctx, opportunity.website.id),
    listKeywords(ctx, opportunity.website.id),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {back}
      <PageHeader title="Edit opportunity" description={website.domain} />
      <OpportunityForm
        mode="edit"
        opportunityId={opportunity.id}
        website={{ id: website.id, name: website.name, services: website.services, targetLocations: website.targetLocations }}
        keywords={keywords.map((k) => ({ id: k.id, term: k.term, searchVolume: k.searchVolume, difficulty: k.difficulty }))}
        initialValues={opportunityToFormValues(opportunity)}
        canPrioritize={can(ctx, "content:approve")}
      />
    </div>
  );
}
