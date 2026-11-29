import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon, SearchIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import { requirePageAuth } from "@/server/auth/guards";
import { listWebsites } from "@/server/websites/website.service";

const nav = getNavItem("/dashboard/keywords");

export const metadata: Metadata = { title: nav.title };

const numberFormat = new Intl.NumberFormat("en");

export default async function KeywordsPage() {
  const ctx = await requirePageAuth();
  const websites = await listWebsites(ctx);

  return (
    <div className="space-y-6">
      <PageHeader title={nav.title} description="Keywords are tracked per website. Choose a website to manage its keywords." />
      {websites.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title="No websites yet"
          description="Add a client website first, then add or import its keywords."
          action={
            <Button variant="outline" render={<Link href="/dashboard/clients" />} nativeButton={false}>
              Go to clients
            </Button>
          }
        />
      ) : (
        <ul className="divide-y rounded-xl border">
          {websites.map((website) => (
            <li key={website.id}>
              <Link
                href={`/dashboard/websites/${website.id}/keywords`}
                className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{website.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {website.domain} · {website.clientWorkspace.name}
                  </span>
                </span>
                <span className="shrink-0 text-right text-sm tabular-nums">
                  <span className="block">{numberFormat.format(website._count.keywords)} keywords</span>
                  <span className="block text-xs text-muted-foreground">
                    {numberFormat.format(website._count.opportunities)} opportunities
                  </span>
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
