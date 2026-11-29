import Link from "next/link";
import { ChevronRightIcon, GlobeIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { CMS_LABELS } from "@/config/website-options";
import type { WebsitePlatform } from "@/generated/prisma/enums";

export type WebsiteListItem = {
  id: string;
  name: string;
  domain: string;
  platform: WebsitePlatform;
  industry: string | null;
  clientWorkspace: { id: string; name: string };
};

/** A linked list of websites. Set `showClient` where sites from several clients mix. */
export function WebsiteList({ websites, showClient = false }: { websites: WebsiteListItem[]; showClient?: boolean }) {
  return (
    <ul className="divide-y rounded-xl border">
      {websites.map((website) => (
        <li key={website.id}>
          <Link
            href={`/dashboard/websites/${website.id}`}
            className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
              <GlobeIcon className="size-4 text-muted-foreground" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{website.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {website.domain}
                {showClient && <> · {website.clientWorkspace.name}</>}
                {website.industry && <> · {website.industry}</>}
              </span>
            </span>
            <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">
              {CMS_LABELS[website.platform]}
            </Badge>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
