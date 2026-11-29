"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangleIcon, LinkIcon, RefreshCwIcon, Undo2Icon, XIcon } from "@/components/icons";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { applyLinksAction, refreshLinksAction, rejectLinkAction, restoreLinkAction } from "../../actions";

export type LinkItem = {
  id: string;
  anchorText: string;
  context: string | null;
  score: number;
  reasons: string[];
  linkable: boolean;
  page: { id: string; title: string; live: boolean };
};

function Highlighted({ context, anchor }: { context: string; anchor: string }) {
  const i = context.toLowerCase().indexOf(anchor.toLowerCase());
  if (i === -1) return <>{context}</>;
  return (
    <>
      {context.slice(0, i)}
      <mark className="rounded bg-primary/15 px-0.5 text-foreground">{context.slice(i, i + anchor.length)}</mark>
      {context.slice(i + anchor.length)}
    </>
  );
}

/** Review internal link suggestions: nothing is inserted until someone chooses it. */
export function InternalLinksCard({
  pageId,
  baseVersionId,
  canEdit,
  editable,
  limit,
  suggestions,
  applied,
  broken,
  rejected,
  inbound,
}: {
  pageId: string;
  baseVersionId: string;
  canEdit: boolean;
  /** The page isn't locked by a job. */
  editable: boolean;
  limit: { max: number; used: number };
  suggestions: LinkItem[];
  applied: LinkItem[];
  broken: LinkItem[];
  rejected: LinkItem[];
  inbound: LinkItem[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(suggestions.filter((s) => s.linkable).map((s) => s.id)));

  function run<T>(action: () => Promise<{ ok: boolean; data?: T; error?: { message: string } }>, success: (data: T) => string) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(success(result.data as T));
      else toast.error(result.error?.message ?? "Something went wrong");
      router.refresh();
    });
  }

  const chosen = suggestions.filter((s) => s.linkable && selected.has(s.id)).map((s) => s.id);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <LinkIcon className="size-4" aria-hidden />
            Internal links
          </CardTitle>
          <CardDescription>
            {limit.used} of up to {limit.max} links for a page this length.
          </CardDescription>
        </div>
        {canEdit && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run<{ suggestions: number }>(() => refreshLinksAction(pageId), (d) => `${d.suggestions} suggestion(s)`)}>
            <RefreshCwIcon data-icon="inline-start" className={pending ? "animate-spin" : undefined} aria-hidden />
            Find links
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {suggestions.length === 0 ? (
          <p className="text-muted-foreground">
            {canEdit ? "No suggestions. Use Find links after related pages are written or published." : "No suggestions yet."}
          </p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run<{ versionNumber: number; applied: number; skipped: number }>(
                () => applyLinksAction(pageId, { baseVersionId, linkIds: chosen }),
                (d) => `Added ${d.applied} link(s) as version ${d.versionNumber}${d.skipped ? ` (${d.skipped} couldn't be placed)` : ""}`,
              );
            }}
          >
            <ul className="space-y-3">
              {suggestions.map((s) => (
                <li key={s.id} className="flex gap-2 rounded-lg border p-2.5">
                  {canEdit && (
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0 accent-primary"
                      checked={s.linkable && selected.has(s.id)}
                      disabled={!s.linkable || pending}
                      aria-label={`Add link to ${s.page.title}`}
                      onChange={(e) =>
                        setSelected((cur) => {
                          const next = new Set(cur);
                          if (e.target.checked) next.add(s.id);
                          else next.delete(s.id);
                          return next;
                        })
                      }
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium">&ldquo;{s.anchorText}&rdquo;</span>
                      <span className="text-muted-foreground">→</span>
                      <Link href={`/dashboard/pages/${s.page.id}`} className="underline-offset-4 hover:underline">
                        {s.page.title}
                      </Link>
                      {!s.page.live && <Badge variant="outline">Not published yet</Badge>}
                    </p>
                    {s.context ? (
                      <p className="text-xs text-muted-foreground">
                        <Highlighted context={s.context} anchor={s.anchorText} />
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">Not mentioned in the text yet: add a sentence about it in the editor to link it.</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {Math.round(s.score * 100)}% relevant · {s.reasons.join(" · ")}
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending}
                      aria-label={`Reject link to ${s.page.title}`}
                      title="Don't suggest this link again"
                      onClick={() => run(() => rejectLinkAction(s.id), () => "Suggestion rejected")}
                    >
                      <XIcon aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {canEdit && (
              <div className="space-y-1">
                <Button type="submit" disabled={pending || chosen.length === 0 || !editable}>
                  Add {chosen.length || ""} selected link{chosen.length === 1 ? "" : "s"}
                </Button>
                <p className="text-xs text-muted-foreground">
                  {editable ? "This saves a new version, which needs approval again before publishing." : "The page can't be edited while a job is running."}
                </p>
              </div>
            )}
          </form>
        )}

        {broken.length > 0 && (
          <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <p className="flex items-center gap-2 font-medium text-destructive">
              <AlertTriangleIcon className="size-4" aria-hidden /> Links to pages that aren&apos;t live
            </p>
            <ul className="list-disc pl-5 text-xs">
              {broken.map((l) => (
                <li key={l.id}>
                  &ldquo;{l.anchorText}&rdquo; → {l.page.title}. Publish that page or remove the link in the editor.
                </li>
              ))}
            </ul>
          </div>
        )}

        {applied.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Links on this page</p>
            <ul className="space-y-0.5">
              {applied.map((l) => (
                <li key={l.id}>
                  &ldquo;{l.anchorText}&rdquo; →{" "}
                  <Link href={`/dashboard/pages/${l.page.id}`} className="underline-offset-4 hover:underline">
                    {l.page.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {inbound.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Pages linking here</p>
            <ul className="space-y-0.5">
              {inbound.map((l) => (
                <li key={l.id}>
                  <Link href={`/dashboard/pages/${l.page.id}`} className="underline-offset-4 hover:underline">
                    {l.page.title}
                  </Link>
                  <span className="text-xs text-muted-foreground"> · &ldquo;{l.anchorText}&rdquo;{l.linkable ? "" : " (suggested)"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {rejected.length > 0 && canEdit && (
          <details className="border-t pt-3">
            <summary className="cursor-pointer text-xs text-muted-foreground">Rejected suggestions ({rejected.length})</summary>
            <ul className="mt-2 space-y-1">
              {rejected.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 text-xs">
                  <span>
                    &ldquo;{l.anchorText}&rdquo; → {l.page.title}
                  </span>
                  <Button size="xs" variant="ghost" disabled={pending} onClick={() => run(() => restoreLinkAction(l.id), () => "It can be suggested again")}>
                    <Undo2Icon data-icon="inline-start" aria-hidden />
                    Undo
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
