"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/forms/form-actions";
import { FormField, fieldA11y } from "@/components/forms/form-field";
import { NativeSelect } from "@/components/forms/native-select";
import { useActionForm } from "@/hooks/use-action-form";
import { INTENT_LABELS } from "@/lib/opportunities/status";
import { keywordInputSchema } from "@/lib/validation/keyword";
import { addKeywordAction } from "../../../../keywords/actions";

const intentOptions = [
  { value: "", label: "Not set" },
  ...Object.entries(INTENT_LABELS).map(([value, label]) => ({ value, label })),
];

const EMPTY = { term: "", intent: "", searchVolume: "", difficulty: "" };

export function AddKeywordForm({ websiteId }: { websiteId: string }) {
  const router = useRouter();
  const form = useActionForm({
    initialValues: EMPTY,
    schema: keywordInputSchema,
    submit: (v) => addKeywordAction(websiteId, { ...v, intent: v.intent || null }),
    onSuccess: () => {
      toast.success(`Added "${form.values.term.trim()}"`);
      (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).forEach((k) => form.setValue(k, ""));
      router.refresh();
    },
  });
  const { values, setValue, fieldErrors: errors, formError, pending, handleSubmit } = form;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-start">
        <FormField id="kw-term" label="Keyword" required error={errors.term}>
          <Input
            id="kw-term"
            value={values.term}
            onChange={(e) => setValue("term", e.target.value)}
            placeholder="emergency plumber austin"
            maxLength={200}
            disabled={pending}
            {...fieldA11y("kw-term", errors.term)}
          />
        </FormField>
        <FormField id="kw-intent" label="Intent" error={errors.intent}>
          <NativeSelect
            id="kw-intent"
            value={values.intent}
            onChange={(e) => setValue("intent", e.target.value)}
            options={intentOptions}
            disabled={pending}
          />
        </FormField>
        <FormField id="kw-volume" label="Volume" error={errors.searchVolume}>
          <Input
            id="kw-volume"
            inputMode="numeric"
            value={values.searchVolume}
            onChange={(e) => setValue("searchVolume", e.target.value)}
            placeholder="1200"
            disabled={pending}
            {...fieldA11y("kw-volume", errors.searchVolume)}
          />
        </FormField>
        <FormField id="kw-difficulty" label="Difficulty" error={errors.difficulty}>
          <Input
            id="kw-difficulty"
            inputMode="numeric"
            value={values.difficulty}
            onChange={(e) => setValue("difficulty", e.target.value)}
            placeholder="0–100"
            disabled={pending}
            {...fieldA11y("kw-difficulty", errors.difficulty)}
          />
        </FormField>
        <Button type="submit" disabled={pending} className="sm:mt-[1.375rem]">
          {pending ? "Adding…" : "Add"}
        </Button>
      </div>
      <FormError message={formError} />
    </form>
  );
}
