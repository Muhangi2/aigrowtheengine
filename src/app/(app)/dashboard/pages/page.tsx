import type { Metadata } from "next";
import Link from "next/link";
import { FileTextIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { PageStatusBadge } from "@/components/content/page-status-badge";
import { QualityStatusBadge } from "@/components/quality/quality-status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import type { PageStatus } from "@/generated/prisma/enums";
import { PAGE_STATUS_LABELS } from "@/lib/pages/lifecycle";
import { cn } from "@/lib/utils";
import { requirePageAuth } from "@/server/auth/guards";
import { listPages } from "@/server/pages/page.service";

const nav = getNavItem("/dashboard/pages");

export const metadata: Metadata = { title: nav.title };

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const numberFormat = new Intl.NumberFormat("en");

const TABS: { status: PageStatus | null; label: string }[] = [
  { status: null, label: "All" },
  { status: "REVIEW_REQUIRED", label: "Needs review" },
  { status: "DRAFT", label: PAGE_STATUS_LABELS.DRAFT },
  { status: "APPROVED", label: PAGE_STATUS_LABELS.APPROVED },
  { status: "PUBLISHED", label: PAGE_STATUS_LABELS.PUBLISHED },
  { status: "FAILED", label: PAGE_STATUS_LABELS.FAILED },
];

export default async function PagesPage({ searchParams }: PageProps<"/dashboard/pages">) {
  const ctx = await requirePageAuth();
  const query = await searchParams;
  const status = typeof query.status === "string" ? query.status : undefined;
  const { pages, counts } = await listPages(ctx, { status });
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader title={nav.title} description={nav.description} />

      <nav aria-label="Filter by status" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map((tab) => {
          const active = (tab.status ?? undefined) === status;
          const count = tab.status ? (counts[tab.status] ?? 0) : total;
          return (
            <Link
              key={tab.label}
              href={tab.status ? `/dashboard/pages?status=${tab.status}` : "/dashboard/pages"}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors",
                active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {tab.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-primary-foreground/20" : "bg-muted")}>{count}</span>
            </Link>
          );
        })}
      </nav>

      {pages.length === 0 ? (
        status ? (
          <EmptyState icon={FileTextIcon} title={`No pages are ${PAGE_STATUS_LABELS[status as PageStatus]?.toLowerCase() ?? "in this state"}`} />
        ) : (
          <EmptyState
            icon={FileTextIcon}
            title="No pages yet"
            description="Pages are created when you generate one from an accepted opportunity."
            action={
              <Button variant="outline" render={<Link href="/dashboard/opportunities?status=ACCEPTED" />} nativeButton={false}>
                Accepted opportunities
              </Button>
            }
          />
        )
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <caption className="sr-only">Pages, most recently changed first</caption>
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Page</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="hidden px-3 py-2 font-medium lg:table-cell">Quality</th>
                <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Version</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pages.map((page) => (
                <tr key={page.id} className="hover:bg-muted/30">
                  <td className="max-w-md px-3 py-2.5">
                    <Link href={`/dashboard/pages/${page.id}`} className="block truncate font-medium hover:underline">
                      {page.title}
                    </Link>
                    <span className="block truncate text-xs text-muted-foreground">
                      {page.website.name}
                      {page.currentVersion?.wordCount ? ` · ${numberFormat.format(page.currentVersion.wordCount)} words` : ""}
                    </span>
                  </td>
                  <td className="px-3 py-2.5"><PageStatusBadge status={page.status} /></td>
                  <td className="hidden px-3 py-2.5 lg:table-cell"><QualityStatusBadge status={page.currentVersion?.qualityStatus ?? null} /></td>
                  <td className="hidden px-3 py-2.5 text-muted-foreground md:table-cell">
                    {page.currentVersion ? `v${page.currentVersion.versionNumber}` : "—"}
                    {page.approvedVersion && page.status !== "APPROVED" && (
                      <span className="block text-xs">v{page.approvedVersion.versionNumber} approved</span>
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 text-right whitespace-nowrap text-muted-foreground sm:table-cell">
                    {dateFormat.format(page.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
