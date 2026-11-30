import type { Metadata } from "next";
import Link from "next/link";
import { GlobeIcon, PencilIcon, PlusIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { BackLink } from "@/components/shared/back-link";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { listWebsites } from "@/server/websites/website.service";
import { getWorkspace } from "@/server/workspaces/workspace.service";
import { WebsiteList } from "../../websites/_components/website-list";

export const metadata: Metadata = { title: "Business" };

export default async function ClientDetailsPage({ params }: PageProps<"/dashboard/clients/[workspaceId]">) {
  const { workspaceId } = await params;
  const ctx = await requirePageAuth();
  const [workspace, websites] = await Promise.all([
    orNotFound(getWorkspace(ctx, workspaceId)),
    listWebsites(ctx, { workspaceId }),
  ]);
  const canEditWorkspace = can(ctx, "workspaces:manage");
  const canAddWebsite = can(ctx, "websites:manage");

  const addWebsite = canAddWebsite && (
    <Button render={<Link href={`/dashboard/clients/${workspace.id}/websites/new`} />} nativeButton={false}>
      <PlusIcon data-icon="inline-start" aria-hidden />
      Add website
    </Button>
  );

  return (
    <div className="space-y-6">
      <BackLink href="/dashboard/clients">Businesses</BackLink>
      <PageHeader
        title={workspace.name}
        description={workspace.description ?? undefined}
        actions={
          <>
            {canEditWorkspace && (
              <Button
                variant="outline"
                render={<Link href={`/dashboard/clients/${workspace.id}/edit`} />}
                nativeButton={false}
              >
                <PencilIcon data-icon="inline-start" aria-hidden />
                Edit
              </Button>
            )}
            {addWebsite}
          </>
        }
      />

      <section aria-labelledby="websites-heading" className="space-y-3">
        <h2 id="websites-heading" className="text-lg font-medium">
          Websites
        </h2>
        {websites.length === 0 ? (
          <EmptyState
            icon={GlobeIcon}
            title="No websites yet"
            description={
              canAddWebsite
                ? "Add this business's website to set up its business and brand profile."
                : "An admin or owner can add websites for this business."
            }
            action={addWebsite}
          />
        ) : (
          <WebsiteList websites={websites} />
        )}
      </section>
    </div>
  );
}
