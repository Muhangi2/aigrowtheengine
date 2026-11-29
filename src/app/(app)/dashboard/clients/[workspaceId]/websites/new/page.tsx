import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { getWorkspace } from "@/server/workspaces/workspace.service";
import { WebsiteForm } from "../../../../websites/_components/website-form";

export const metadata: Metadata = { title: "Add website" };

export default async function NewWebsitePage({ params }: PageProps<"/dashboard/clients/[workspaceId]/websites/new">) {
  const { workspaceId } = await params;
  const ctx = await requirePageAuth();
  const workspace = await orNotFound(getWorkspace(ctx, workspaceId));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href={`/dashboard/clients/${workspace.id}`}>{workspace.name}</BackLink>
      <PageHeader
        title="Add website"
        description={`Set up a website for ${workspace.name}. The business and brand details guide future research and content.`}
      />
      {can(ctx, "websites:manage") ? (
        <WebsiteForm mode="create" workspaceId={workspace.id} />
      ) : (
        <AccessDenied message="Only admins and owners can add websites." />
      )}
    </div>
  );
}
