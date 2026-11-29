import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { WorkspaceForm } from "../_components/workspace-form";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage() {
  const ctx = await requirePageAuth();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href="/dashboard/clients">Clients</BackLink>
      <PageHeader title="Add client" description="Create a workspace for a client's websites and content." />
      {can(ctx, "workspaces:manage") ? (
        <WorkspaceForm mode="create" />
      ) : (
        <AccessDenied message="Only admins and owners can add clients." />
      )}
    </div>
  );
}
