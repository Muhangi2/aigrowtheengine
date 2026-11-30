import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { WorkspaceForm } from "../_components/workspace-form";

export const metadata: Metadata = { title: "Add business" };

export default async function NewClientPage() {
  const ctx = await requirePageAuth();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <BackLink href="/dashboard/clients">Businesses</BackLink>
      <PageHeader title="Add business" description="Create a workspace for your business, a brand, or an agency client." />
      {can(ctx, "workspaces:manage") ? (
        <WorkspaceForm mode="create" />
      ) : (
        <AccessDenied message="Only admins and owners can add businesses." />
      )}
    </div>
  );
}
