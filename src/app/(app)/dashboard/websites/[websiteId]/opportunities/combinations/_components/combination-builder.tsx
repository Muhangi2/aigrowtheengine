"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OpportunityPriority, SearchIntent } from "@/generated/prisma/enums";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormActions, FormError } from "@/components/forms/form-actions";
import { FormField } from "@/components/forms/form-field";
import { NativeSelect } from "@/components/forms/native-select";
import { TagInput } from "@/components/forms/tag-input";
import { INTENT_LABELS, PRIORITY_LABELS } from "@/lib/opportunities/status";
import { combinationInputSchema } from "@/lib/validation/opportunity";
import { toFieldErrors } from "@/lib/validation/common";
import { createCombinationsAction } from "../../../../../opportunities/actions";

const MAX_PAGES = 200;

/** Choose services and locations; one Service + Location opportunity is created per pair. */
export function CombinationBuilder({
  websiteId,
  services: profileServices,
  locations: profileLocations,
  canPrioritize,
}: {
  websiteId: string;
  services: string[];
  locations: string[];
  canPrioritize: boolean;
}) {
  const router = useRouter();
  const [services, setServices] = useState<string[]>(profileServices);
  const [locations, setLocations] = useState<string[]>(profileLocations);
  const [intent, setIntent] = useState<SearchIntent>("TRANSACTIONAL");
  const [priority, setPriority] = useState<OpportunityPriority>("MEDIUM");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const count = services.length * locations.length;
  const preview = services.slice(0, 3).flatMap((s) => locations.slice(0, 2).map((l) => `${s} in ${l}`)).slice(0, 4);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const values = { services, locations, intent, priority };
    const check = combinationInputSchema.safeParse(values);
    if (!check.success) {
      const fieldErrors = toFieldErrors(check.error);
      setErrors(fieldErrors);
      if (fieldErrors.form) setFormError(fieldErrors.form);
      return;
    }
    setErrors({});
    startTransition(async () => {
      const result = await createCombinationsAction(websiteId, values);
      if (!result.ok) {
        setErrors(result.error.fieldErrors ?? {});
        setFormError(result.error.fieldErrors?.form ?? (result.error.fieldErrors ? null : result.error.message));
        return;
      }
      const { created, skipped } = result.data;
      toast.success(`Created ${created} opportunities${skipped ? `, ${skipped} already existed` : ""}`);
      router.push(`/dashboard/opportunities?website=${websiteId}&template=service-location`);
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Services and locations</CardTitle>
          <CardDescription>Pre-filled from the website profile. Remove any you don&apos;t want pages for.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <FormField id="services" label="Services" required error={errors.services}>
            <TagInput id="services" value={services} onChange={setServices} placeholder="Add a service" disabled={pending} aria-invalid={errors.services ? true : undefined} />
          </FormField>
          <FormField id="locations" label="Locations" required error={errors.locations}>
            <TagInput id="locations" value={locations} onChange={setLocations} placeholder="Add a location" disabled={pending} aria-invalid={errors.locations ? true : undefined} />
          </FormField>
          <FormField id="intent" label="Search intent" required>
            <NativeSelect
              id="intent"
              value={intent}
              onChange={(e) => setIntent(e.target.value as SearchIntent)}
              options={Object.entries(INTENT_LABELS).map(([value, label]) => ({ value, label }))}
              disabled={pending}
            />
          </FormField>
          {canPrioritize && (
            <FormField id="priority" label="Priority" required>
              <NativeSelect
                id="priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as OpportunityPriority)}
                options={Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label }))}
                disabled={pending}
              />
            </FormField>
          )}
        </CardContent>
      </Card>

      <div className="rounded-lg border bg-muted/40 px-4 py-3 text-sm" aria-live="polite">
        {count === 0 ? (
          "Add at least one service and one location."
        ) : (
          <>
            <p>
              <strong className="font-medium">{count}</strong> {count === 1 ? "page" : "pages"} will be proposed
              {count > MAX_PAGES && <span className="text-destructive"> (the limit is {MAX_PAGES})</span>}. Pairs
              that already exist are skipped.
            </p>
            <p className="mt-1 text-muted-foreground">
              For example: {preview.join("; ")}
              {count > preview.length && "…"}
            </p>
          </>
        )}
      </div>

      <FormError message={formError} />
      <FormActions
        pending={pending}
        submitLabel={`Create ${count || ""} opportunities`.replace("  ", " ")}
        pendingLabel="Creating…"
        onCancel={() => router.back()}
      />
    </form>
  );
}
