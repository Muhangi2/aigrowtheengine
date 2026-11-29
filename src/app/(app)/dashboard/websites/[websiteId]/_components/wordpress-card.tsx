"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangleIcon, CheckCircle2Icon, PlugIcon, RefreshCwIcon, XCircleIcon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormActions, FormError } from "@/components/forms/form-actions";
import { FormField, fieldA11y } from "@/components/forms/form-field";
import { NativeSelect } from "@/components/forms/native-select";
import { useActionForm } from "@/hooks/use-action-form";
import { wordpressConnectSchema } from "@/lib/validation/wordpress";
import type { WordPressConnectionView } from "@/server/wordpress/connection.service";
import { connectWordPressAction, disconnectWordPressAction, verifyWordPressAction } from "../../actions";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function ConnectForm({ websiteId, defaultUrl, onDone, onCancel }: { websiteId: string; defaultUrl: string; onDone: () => void; onCancel?: () => void }) {
  const { values, setValue, fieldErrors: errors, formError, pending, handleSubmit } = useActionForm({
    initialValues: { siteUrl: defaultUrl, username: "", applicationPassword: "", postType: "pages" },
    schema: wordpressConnectSchema,
    submit: (v) => connectWordPressAction(websiteId, v),
    onSuccess: () => {
      toast.success("WordPress connected");
      onDone();
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4" autoComplete="off">
      <div className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Use a dedicated, least-privilege login</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5">
          <li>In WordPress, create a user with the <strong>Editor</strong> role (or Author, for posts only). Avoid administrators.</li>
          <li>As that user, go to Users → Profile → Application Passwords, name it &ldquo;AI Growth Engine&rdquo; and click Add.</li>
          <li>Paste the generated password below. You can revoke it in WordPress at any time.</li>
        </ol>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="wp-site" label="WordPress site address" required error={errors.siteUrl} className="sm:col-span-2">
          <Input id="wp-site" value={values.siteUrl} onChange={(e) => setValue("siteUrl", e.target.value)} placeholder="https://example.com" inputMode="url" disabled={pending} {...fieldA11y("wp-site", errors.siteUrl)} />
        </FormField>
        <FormField id="wp-user" label="Username" required error={errors.username}>
          <Input id="wp-user" value={values.username} onChange={(e) => setValue("username", e.target.value)} autoComplete="off" spellCheck={false} disabled={pending} {...fieldA11y("wp-user", errors.username)} />
        </FormField>
        <FormField id="wp-password" label="Application Password" required error={errors.applicationPassword}>
          <Input
            id="wp-password"
            type="password"
            value={values.applicationPassword}
            onChange={(e) => setValue("applicationPassword", e.target.value)}
            autoComplete="new-password"
            placeholder="xxxx xxxx xxxx xxxx xxxx xxxx"
            disabled={pending}
            {...fieldA11y("wp-password", errors.applicationPassword)}
          />
        </FormField>
        <FormField id="wp-type" label="Publish pages as" required>
          <NativeSelect
            id="wp-type"
            value={values.postType}
            onChange={(e) => setValue("postType", e.target.value)}
            options={[
              { value: "pages", label: "WordPress pages" },
              { value: "posts", label: "WordPress posts" },
            ]}
            disabled={pending}
          />
        </FormField>
      </div>
      <p className="text-xs text-muted-foreground">The password is checked, then stored encrypted. It&apos;s never shown again or sent to your browser.</p>
      <FormError message={formError} />
      <FormActions pending={pending} submitLabel="Verify and connect" pendingLabel="Checking…" onCancel={onCancel} />
    </form>
  );
}

export function WordPressCard({
  websiteId,
  baseUrl,
  connection,
  canManage,
}: {
  websiteId: string;
  baseUrl: string;
  connection: WordPressConnectionView;
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: { message: string } }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(success);
      else toast.error(result.error?.message ?? "Something went wrong");
      router.refresh();
    });
  }

  const healthy = connection.status === "ACTIVE";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PlugIcon className="size-4" aria-hidden />
          WordPress
        </CardTitle>
        <CardDescription>
          {connection.connected ? "Approved pages can be sent to this WordPress site." : "Connect the client's WordPress site to publish approved pages."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!connection.connected || editing ? (
          canManage ? (
            <ConnectForm
              websiteId={websiteId}
              defaultUrl={connection.siteUrl ?? baseUrl}
              onDone={() => {
                setEditing(false);
                router.refresh();
              }}
              onCancel={editing ? () => setEditing(false) : undefined}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Not connected. An admin or owner can connect WordPress.</p>
          )
        ) : (
          <>
            <div className="flex items-start gap-2 text-sm">
              {healthy ? (
                <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <XCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
              )}
              <div className="space-y-0.5">
                <p className="font-medium">
                  {healthy ? "Connected" : "Needs attention"} to {connection.siteName ?? connection.siteUrl}
                </p>
                <p className="text-muted-foreground">
                  {connection.siteUrl} · signed in as {connection.username}
                  {connection.roles?.length ? ` (${connection.roles.join(", ")})` : ""} · publishing as {connection.postType}
                </p>
                {connection.verifiedAt && <p className="text-xs text-muted-foreground">Last verified {dateFormat.format(new Date(connection.verifiedAt))}</p>}
                {connection.lastError && <p className="text-sm text-destructive">{connection.lastError}</p>}
              </div>
            </div>
            {connection.warnings && connection.warnings.length > 0 && (
              <ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                {connection.warnings.map((w) => (
                  <li key={w} className="flex gap-2">
                    <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
                    {w}
                  </li>
                ))}
              </ul>
            )}
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={pending} onClick={() => run(() => verifyWordPressAction(websiteId), "Connection checked")}>
                  <RefreshCwIcon data-icon="inline-start" aria-hidden />
                  Verify connection
                </Button>
                <Button variant="outline" disabled={pending} onClick={() => setEditing(true)}>
                  Change credentials
                </Button>
                <Button
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm("Disconnect WordPress? The stored credentials will be deleted. Published pages stay on WordPress.")) {
                      run(() => disconnectWordPressAction(websiteId), "WordPress disconnected");
                    }
                  }}
                >
                  Disconnect
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
