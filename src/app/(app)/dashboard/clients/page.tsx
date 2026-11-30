import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon, PlusIcon, UsersIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { listWorkspaces } from "@/server/workspaces/workspace.service";

const nav = getNavItem("/dashboard/clients");

export const metadata: Metadata = { title: nav.title };

export default async function ClientsPage() {
  const ctx = await requirePageAuth();
  const workspaces = await listWorkspaces(ctx);
  const canManage = can(ctx, "workspaces:manage");

  const addButton = canManage && (
    <Button render={<Link href="/dashboard/clients/new" />} nativeButton={false}>
      <PlusIcon data-icon="inline-start" aria-hidden />
      Add business
    </Button>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={nav.title} description={nav.description} actions={addButton} />

      {workspaces.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title="No businesses yet"
          description={
            canManage
              ? "Add your business to start managing its websites and content. Agencies: add one per client."
              : "An admin or owner can add businesses to this organization."
          }
          action={addButton}
        />
      ) : (
        <ul className="divide-y rounded-xl border">
          {workspaces.map((workspace) => (
            <li key={workspace.id}>
              <Link
                href={`/dashboard/clients/${workspace.id}`}
                className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{workspace.name}</span>
                  {workspace.description && (
                    <span className="block truncate text-xs text-muted-foreground">{workspace.description}</span>
                  )}
                </span>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                  {workspace._count.websites} {workspace._count.websites === 1 ? "website" : "websites"}
                </span>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
