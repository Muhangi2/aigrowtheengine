import type { Metadata } from "next";
import Link from "next/link";
import { GlobeIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import { requirePageAuth } from "@/server/auth/guards";
import { listWebsites } from "@/server/websites/website.service";
import { WebsiteList } from "./_components/website-list";

const nav = getNavItem("/dashboard/websites");

export const metadata: Metadata = { title: nav.title };

export default async function WebsitesPage() {
  const ctx = await requirePageAuth();
  const websites = await listWebsites(ctx);

  return (
    <div className="space-y-6">
      <PageHeader title={nav.title} description={nav.description} />
      {websites.length === 0 ? (
        <EmptyState
          icon={GlobeIcon}
          title="No websites yet"
          description="Websites are added from a business's page. Open a business to add its first site."
          action={
            <Button variant="outline" render={<Link href="/dashboard/clients" />} nativeButton={false}>
              Go to businesses
            </Button>
          }
        />
      ) : (
        <WebsiteList websites={websites} showClient />
      )}
    </div>
  );
}
