"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RotateCcwIcon } from "@/components/icons";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { restoreVersionAction } from "../../actions";

type VersionItem = {
  id: string;
  versionNumber: number;
  source: "AI_GENERATED" | "HUMAN_EDITED" | "IMPORTED";
  createdAt: string;
  author: string | null;
  changeSummary: string | null;
};

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const SOURCE_LABELS = { AI_GENERATED: "AI", HUMAN_EDITED: "Edited", IMPORTED: "Imported" } as const;

/** Every version, newest first. Older versions can be viewed and restored (as a new version). */
export function VersionHistory({
  pageId,
  versions,
  selectedId,
  currentId,
  approvedId,
  publishedId,
  canRestore,
}: {
  pageId: string;
  versions: VersionItem[];
  selectedId: string | null;
  currentId: string | null;
  approvedId: string | null;
  publishedId: string | null;
  canRestore: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function restore(versionNumber: number) {
    if (!currentId) return;
    if (!window.confirm(`Restore version ${versionNumber}? It will be copied into a new draft version; nothing is deleted.`)) return;
    startTransition(async () => {
      const result = await restoreVersionAction(pageId, { versionNumber, baseVersionId: currentId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(`Restored as version ${result.data.versionNumber}`);
      router.push(`/dashboard/pages/${pageId}`);
      router.refresh();
    });
  }

  return (
    <ol className="space-y-1">
      {versions.map((v) => {
        const selected = v.id === selectedId;
        return (
          <li key={v.id} className={selected ? "rounded-lg bg-muted" : undefined}>
            <div className="flex items-start gap-2 px-2 py-1.5">
              <Link
                href={`/dashboard/pages/${pageId}?version=${v.versionNumber}`}
                aria-current={selected ? "page" : undefined}
                className="min-w-0 flex-1 text-sm"
              >
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">v{v.versionNumber}</span>
                  <span className="text-xs text-muted-foreground">{SOURCE_LABELS[v.source]}</span>
                  {v.id === currentId && <Badge variant="secondary">Current</Badge>}
                  {v.id === approvedId && <Badge variant="outline">Approved</Badge>}
                  {v.id === publishedId && <Badge variant="outline">Live</Badge>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {dateFormat.format(new Date(v.createdAt))}
                  {v.author ? ` · ${v.author}` : ""}
                </span>
                {v.changeSummary && <span className="block truncate text-xs text-muted-foreground">{v.changeSummary}</span>}
              </Link>
              {canRestore && v.id !== currentId && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => restore(v.versionNumber)}
                  aria-label={`Restore version ${v.versionNumber}`}
                  title="Restore as a new version"
                >
                  <RotateCcwIcon aria-hidden />
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
