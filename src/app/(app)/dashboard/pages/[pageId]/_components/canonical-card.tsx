"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setCanonicalAction } from "../../actions";

export type CanonicalCardProps = {
  pageId: string;
  selfUrl: string;
  canonicalUrl: string;
  isSelf: boolean;
  canEdit: boolean;
  busy: boolean;
  wordpressCanonicalField: boolean | null;
  needsRepublish: boolean;
  duplicates: { pageId: string; title: string; url: string; live: boolean; overlap: number; canonicalElsewhere: boolean; isCanonicalTarget: boolean }[];
};

const percent = (n: number) => `${Math.round(n * 100)}%`;

export function CanonicalCard(props: CanonicalCardProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(props.isSelf ? "" : props.canonicalUrl);
  const disabled = pending || props.busy || !props.canEdit;

  const save = (canonicalUrl: string | null, success: string) =>
    startTransition(async () => {
      const result = await setCanonicalAction(props.pageId, canonicalUrl);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(success);
      setEditing(false);
      setValue(result.data.canonicalUrl ?? "");
      router.refresh();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Canonical URL</CardTitle>
        <CardDescription>
          The URL search engines should index for this content. Normally the page itself; point it at the original when two pages are
          near-duplicates.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{props.isSelf ? "Self-canonical" : "Points to"}</p>
          <p className="font-mono text-xs break-all">{props.canonicalUrl}</p>
          {!props.isSelf && <p className="text-xs text-muted-foreground">Search engines will index that URL instead of this page ({props.selfUrl}).</p>}
        </div>

        {!props.isSelf && props.wordpressCanonicalField === false && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            WordPress has no canonical field for Rankwell to write to, so this page can&apos;t be published with the override. Install
            Yoast SEO or Rank Math and verify the connection again.
          </p>
        )}
        {props.needsRepublish && (
          <p className="text-xs text-muted-foreground">Changes reach the live page the next time it&apos;s published.</p>
        )}

        {props.duplicates.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Similar pages</p>
            <ul className="space-y-2">
              {props.duplicates.map((d) => (
                <li key={d.pageId} className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2">
                  <div className="min-w-0">
                    <a href={`/dashboard/pages/${d.pageId}`} className="font-medium underline-offset-4 hover:underline">
                      {d.title}
                    </a>
                    <p className="text-xs text-muted-foreground">
                      {percent(d.overlap)} overlap · {d.live ? "live" : "not live"}
                      {d.canonicalElsewhere ? " · points its canonical elsewhere" : ""}
                    </p>
                  </div>
                  {d.isCanonicalTarget ? (
                    <span className="shrink-0 text-xs text-muted-foreground">Canonical</span>
                  ) : (
                    props.canEdit &&
                    !d.canonicalElsewhere && (
                      <Button size="sm" variant="outline" className="shrink-0" disabled={disabled} onClick={() => save(d.url, `Canonical now points to “${d.title}”`)}>
                        Use as canonical
                      </Button>
                    )
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {props.canEdit &&
          (editing ? (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                save(value.trim() || null, value.trim() ? "Canonical URL saved" : "This page is its own canonical again");
              }}
            >
              <Label htmlFor="canonical-url">Canonical URL</Label>
              <Input
                id="canonical-url"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={props.selfUrl}
                inputMode="url"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">A URL or path on this website. Leave empty for the page itself.</p>
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={disabled}>
                  Save
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={disabled} onClick={() => setEditing(true)}>
                {props.isSelf ? "Set a canonical URL" : "Change"}
              </Button>
              {!props.isSelf && (
                <Button size="sm" variant="ghost" disabled={disabled} onClick={() => save(null, "This page is its own canonical again")}>
                  Make self-canonical
                </Button>
              )}
            </div>
          ))}
      </CardContent>
    </Card>
  );
}
