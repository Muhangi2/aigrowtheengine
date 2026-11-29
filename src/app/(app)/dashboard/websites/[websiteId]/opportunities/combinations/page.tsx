import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { getWebsite } from "@/server/websites/website.service";
import { CombinationBuilder } from "./_components/combination-builder";

export const metadata: Metadata = { title: "Service + Location pages" };

export default async function CombinationsPage({
  params,
}: PageProps<"/dashboard/websites/[websiteId]/opportunities/combinations">) {
  const { websiteId } = await params;
  const ctx = await requirePageAuth();
  const website = await orNotFound(getWebsite(ctx, websiteId));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href={`/dashboard/websites/${website.id}`}>{website.name}</BackLink>
      <PageHeader
        title="Service + Location pages"
        description="Propose a local landing page for every combination of service and location."
      />
      {can(ctx, "content:create") ? (
        <CombinationBuilder
          websiteId={website.id}
          services={website.services}
          locations={website.targetLocations}
          canPrioritize={can(ctx, "content:approve")}
        />
      ) : (
        <AccessDenied message="Editors, admins and owners can create opportunities." />
      )}
    </div>
  );
}
