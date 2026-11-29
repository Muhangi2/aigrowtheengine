import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { getWebsite } from "@/server/websites/website.service";
import { WebsiteForm } from "../../_components/website-form";
import { websiteToFormValues } from "../../_components/website-form-values";

export const metadata: Metadata = { title: "Edit website" };

export default async function EditWebsitePage({ params }: PageProps<"/dashboard/websites/[websiteId]/edit">) {
  const { websiteId } = await params;
  const ctx = await requirePageAuth();
  const website = await orNotFound(getWebsite(ctx, websiteId));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href={`/dashboard/websites/${website.id}`}>{website.name}</BackLink>
      <PageHeader title="Edit website" description={website.domain} />
      {can(ctx, "websites:manage") ? (
        <WebsiteForm mode="edit" websiteId={website.id} initialValues={websiteToFormValues(website)} />
      ) : (
        <AccessDenied message="Only admins and owners can edit websites." />
      )}
    </div>
  );
}
