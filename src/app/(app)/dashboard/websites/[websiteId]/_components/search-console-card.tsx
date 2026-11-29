"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3Icon, CheckCircle2Icon, RefreshCwIcon, XCircleIcon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/forms/native-select";
import { WorkflowRunTracker } from "@/components/workflows/workflow-run-tracker";
import type { PropertyOption, SearchConsoleConnectionView } from "@/server/google/connection.service";
import {
  disconnectSearchConsoleAction,
  listSearchConsolePropertiesAction,
  selectSearchConsolePropertyAction,
  startSearchConsoleConnectAction,
  syncSearchConsoleAction,
} from "../../actions";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const PERMISSION_LABELS: Record<string, string> = { siteOwner: "Owner", siteFullUser: "Full user", siteRestrictedUser: "Restricted user" };

export function SearchConsoleCard({ websiteId, connection, canManage }: { websiteId: string; connection: SearchConsoleConnectionView; canManage: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [properties, setProperties] = useState<PropertyOption[] | null>(null);
  const [choice, setChoice] = useState("");
  const [runId, setRunId] = useState<string | null>(null);

  // Outcome of the Google redirect.
  useEffect(() => {
    const outcome = searchParams.get("searchConsole");
    if (outcome === "connected") toast.success("Google account connected. Now choose a property.");
    else if (outcome === "denied") toast.error("Google access wasn't granted.");
    else if (outcome === "error") toast.error("Connecting Google Search Console failed. Try again.");
  }, [searchParams]);

  const needsProperty = connection.connected && connection.status === "ACTIVE" && !connection.propertyUrl;
  useEffect(() => {
    if (!needsProperty || !canManage || properties) return;
    startTransition(async () => {
      const result = await listSearchConsolePropertiesAction(websiteId);
      if (result.ok) {
        setProperties(result.data);
        setChoice(result.data.find((p) => p.matchesWebsite)?.siteUrl ?? result.data[0]?.siteUrl ?? "");
      } else toast.error(result.error.message);
    });
  }, [needsProperty, canManage, properties, websiteId]);

  function connect() {
    startTransition(async () => {
      const result = await startSearchConsoleConnectAction(websiteId);
      if (result.ok) window.location.assign(result.data.url);
      else toast.error(result.error.message);
    });
  }

  function run<T>(action: () => Promise<{ ok: boolean; data?: T; error?: { message: string } }>, success: string, after?: (data: T) => void) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(success);
        after?.(result.data as T);
      } else toast.error(result.error?.message ?? "Something went wrong");
      router.refresh();
    });
  }

  const healthy = connection.status === "ACTIVE";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3Icon className="size-4" aria-hidden />
          Google Search Console
        </CardTitle>
        <CardDescription>Imports clicks, impressions, CTR and average position. Read-only access.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!connection.configured && !connection.connected ? (
          <p className="text-muted-foreground">Search Console isn&apos;t set up on this server yet (Google OAuth client).</p>
        ) : !connection.connected ? (
          canManage ? (
            <div className="space-y-2">
              <p className="text-muted-foreground">
                Sign in with a Google account that has access to this site in Search Console. We only ask for read-only access to Search Console data.
              </p>
              <Button onClick={connect} disabled={pending}>
                Connect Google account
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground">Not connected. An admin or owner can connect it.</p>
          )
        ) : (
          <>
            <div className="flex items-start gap-2">
              {healthy ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden /> : <XCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
              <div className="space-y-0.5">
                <p className="font-medium">
                  {healthy ? "Connected" : connection.status === "EXPIRED" ? "Access expired" : "Needs attention"}
                  {connection.googleEmail ? ` as ${connection.googleEmail}` : ""}
                </p>
                {connection.propertyUrl && (
                  <p className="text-muted-foreground">
                    Property: {connection.propertyUrl}
                    {connection.permissionLevel ? ` (${PERMISSION_LABELS[connection.permissionLevel] ?? connection.permissionLevel})` : ""}
                  </p>
                )}
                {connection.lastSyncedAt && (
                  <p className="text-xs text-muted-foreground">
                    Last synced {dateFormat.format(new Date(connection.lastSyncedAt))}
                    {connection.dataThrough ? ` · data through ${connection.dataThrough}` : ""}
                  </p>
                )}
                {connection.lastError && <p className="text-destructive">{connection.lastError}</p>}
              </div>
            </div>

            {needsProperty && canManage && (
              <div className="space-y-2">
                {properties === null ? (
                  <p className="text-muted-foreground">Loading your Search Console properties…</p>
                ) : properties.length === 0 ? (
                  <p className="text-muted-foreground">This Google account has no verified Search Console properties. Add the site in Search Console, or connect a different account.</p>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="flex-1 space-y-1">
                      <label htmlFor="gsc-property" className="text-xs font-medium text-muted-foreground">
                        Search Console property
                      </label>
                      <NativeSelect
                        id="gsc-property"
                        value={choice}
                        onChange={(e) => setChoice(e.target.value)}
                        options={properties.map((p) => ({ value: p.siteUrl, label: `${p.siteUrl}${p.matchesWebsite ? " (matches this website)" : ""}` }))}
                      />
                    </div>
                    <Button disabled={pending || !choice} onClick={() => run(() => selectSearchConsolePropertyAction(websiteId, choice), "Property selected")}>
                      Use this property
                    </Button>
                  </div>
                )}
              </div>
            )}

            {canManage && (
              <div className="flex flex-wrap gap-2">
                {healthy && connection.propertyUrl && (
                  <Button variant="outline" disabled={pending || runId !== null} onClick={() => run<{ runId: string }>(() => syncSearchConsoleAction(websiteId), "Sync started", (d) => setRunId(d.runId))}>
                    <RefreshCwIcon data-icon="inline-start" aria-hidden />
                    Sync now
                  </Button>
                )}
                {!healthy && (
                  <Button disabled={pending} onClick={connect}>
                    Reconnect Google account
                  </Button>
                )}
                {connection.propertyUrl && (
                  <Button variant="outline" render={<Link href={`/dashboard/analytics?website=${websiteId}`} />} nativeButton={false}>
                    View analytics
                  </Button>
                )}
                <Button
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm("Disconnect Search Console? Google access is revoked. Data already imported is kept.")) {
                      run(() => disconnectSearchConsoleAction(websiteId), "Search Console disconnected");
                    }
                  }}
                >
                  Disconnect
                </Button>
              </div>
            )}
            {runId && (
              <WorkflowRunTracker
                runId={runId}
                onSettled={(r) => {
                  if (r.status === "SUCCEEDED") toast.success("Search Console data synced");
                  setRunId(null);
                  router.refresh();
                }}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
