"use client";

import { useState, useTransition } from "react";
import type { z } from "zod";
import type { ActionResult } from "@/lib/errors";
import { toFieldErrors } from "@/lib/validation/website";

/**
 * Shared form state for Server Action forms: values, client-side validation
 * with the same schema the server uses, pending state, and per-field and
 * form-level errors from the server.
 */
export function useActionForm<Values extends Record<string, unknown>, Result>({
  initialValues,
  schema,
  submit,
  onSuccess,
}: {
  initialValues: Values;
  schema: z.ZodType;
  submit: (values: Values) => Promise<ActionResult<Result>>;
  onSuccess: (data: Result) => void;
}) {
  const [values, setValues] = useState<Values>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function setValue<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    // Clear a field's errors (including nested ones like "templateInputs.service") once it's edited.
    const name = key as string;
    if (Object.keys(fieldErrors).some((k) => k === name || k.startsWith(`${name}.`))) {
      setFieldErrors((current) =>
        Object.fromEntries(Object.entries(current).filter(([k]) => k !== name && !k.startsWith(`${name}.`))),
      );
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const check = schema.safeParse(values);
    if (!check.success) {
      setFieldErrors(toFieldErrors(check.error));
      focusFirstInvalid(event.currentTarget);
      return;
    }

    const form = event.currentTarget;
    startTransition(async () => {
      const result = await submit(values);
      if (result.ok) {
        setFieldErrors({});
        onSuccess(result.data);
        return;
      }
      setFieldErrors(result.error.fieldErrors ?? {});
      setFormError(result.error.fieldErrors ? null : result.error.message);
      if (result.error.fieldErrors) focusFirstInvalid(form);
    });
  }

  return { values, setValue, fieldErrors, formError, pending, handleSubmit };
}

function focusFirstInvalid(form: HTMLFormElement) {
  // Wait for the error attributes to render.
  requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
}
