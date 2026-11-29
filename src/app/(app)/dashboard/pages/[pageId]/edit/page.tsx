import type { Metadata } from "next";
import { AccessDenied } from "@/components/shared/access-denied";
import { BackLink } from "@/components/shared/back-link";
import { PageStatusBadge } from "@/components/content/page-status-badge";
import { PAGE_STATUS_LABELS, isPageEditable } from "@/lib/pages/lifecycle";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { getPageForEditing } from "@/server/pages/page-editor.service";
import { PageEditor } from "./_components/page-editor";

export const metadata: Metadata = { title: "Edit page" };

export default async function EditPage({ params }: PageProps<"/dashboard/pages/[pageId]/edit">) {
  const { pageId } = await params;
  const ctx = await requirePageAuth();
  const { page, version, document } = await orNotFound(getPageForEditing(ctx, pageId));

  const header = (
    <div className="space-y-2">
      <BackLink href={`/dashboard/pages/${page.id}`}>Back to page</BackLink>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Edit: {page.title}</h1>
        <PageStatusBadge status={page.status} />
      </div>
      <p className="text-sm text-muted-foreground">
        {page.website.domain}
        {version ? ` · editing from version ${version.versionNumber}. Saving creates a new version; earlier versions are kept.` : ""}
      </p>
    </div>
  );

  if (!can(ctx, "content:edit")) {
    return (
      <div className="space-y-6">
        {header}
        <AccessDenied message="Editors, admins and owners can edit pages." />
      </div>
    );
  }
  if (!isPageEditable(page.status) || !version || !document) {
    return (
      <div className="space-y-6">
        {header}
        <AccessDenied
          message={
            !version
              ? "This page has no content to edit yet."
              : `The page can't be edited while it's ${PAGE_STATUS_LABELS[page.status].toLowerCase()}. Try again when it finishes.`
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}
      <PageEditor
        pageId={page.id}
        baseUrl={page.website.baseUrl}
        initialDocument={document}
        initialBaseVersionId={version.id}
        baseVersionNumber={version.versionNumber}
      />
    </div>
  );
}
