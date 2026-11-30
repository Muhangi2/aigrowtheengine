import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { getWorkspace } from "@/server/workspaces/workspace.service";
import { WorkspaceForm } from "../../_components/workspace-form";

export const metadata: Metadata = { title: "Edit business" };

export default async function EditClientPage({ params }: PageProps<"/dashboard/clients/[workspaceId]/edit">) {
  const { workspaceId } = await params;
  const ctx = await requirePageAuth();
  const workspace = await orNotFound(getWorkspace(ctx, workspaceId));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href={`/dashboard/clients/${workspace.id}`}>{workspace.name}</BackLink>
      <PageHeader title="Edit business" />
      {can(ctx, "workspaces:manage") ? (
        <WorkspaceForm
          mode="edit"
          workspaceId={workspace.id}
          initialValues={{ name: workspace.name, description: workspace.description ?? "" }}
        />
      ) : (
        <AccessDenied message="Only admins and owners can edit businesses." />
      )}
    </div>
  );
}
