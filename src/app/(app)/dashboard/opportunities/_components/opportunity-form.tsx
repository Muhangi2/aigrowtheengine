"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { OpportunityPriority, SearchIntent } from "@/generated/prisma/enums";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormActions, FormError } from "@/components/forms/form-actions";
import { FormField, fieldA11y } from "@/components/forms/form-field";
import { NativeSelect } from "@/components/forms/native-select";
import { TagInput } from "@/components/forms/tag-input";
import { useActionForm } from "@/hooks/use-action-form";
import { PAGE_TEMPLATES, emptyTemplateInputs, getPageTemplateOrThrow } from "@/lib/page-templates";
import { INTENT_DESCRIPTIONS, INTENT_LABELS, PRIORITY_LABELS } from "@/lib/opportunities/status";
import { cn } from "@/lib/utils";
import { opportunityInputSchema } from "@/lib/validation/opportunity";
import { createOpportunityAction, updateOpportunityAction } from "../actions";
import type { KeywordOption, OpportunityFormValues, WebsiteContext } from "./form-types";
import { KeywordPicker } from "./keyword-picker";

const intentOptions = Object.entries(INTENT_LABELS).map(([value, label]) => ({ value, label }));
const priorityOptions = Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label }));

type Props = {
  website: WebsiteContext;
  keywords: KeywordOption[];
  initialValues: OpportunityFormValues;
  canPrioritize: boolean;
} & ({ mode: "create"; opportunityId?: undefined } | { mode: "edit"; opportunityId: string });

export function OpportunityForm({ website, keywords, initialValues, canPrioritize, ...props }: Props) {
  const router = useRouter();
  // Fields still showing the template's defaults follow template changes.
  const [touched, setTouched] = useState({ intent: props.mode === "edit", informationNeeded: props.mode === "edit" });

  const form = useActionForm({
    initialValues,
    schema: opportunityInputSchema,
    submit: (v) =>
      props.mode === "create" ? createOpportunityAction(website.id, v) : updateOpportunityAction(props.opportunityId, v),
    onSuccess: ({ id }) => {
      toast.success(props.mode === "create" ? "Opportunity created" : "Changes saved");
      router.push(`/dashboard/opportunities/${id}`);
    },
  });
  const { values, setValue, fieldErrors: errors, formError, pending, handleSubmit } = form;
  const template = getPageTemplateOrThrow(values.templateKey);

  function chooseTemplate(key: string) {
    if (key === values.templateKey) return;
    const next = getPageTemplateOrThrow(key);
    setValue("templateKey", key);
    setValue("templateInputs", emptyTemplateInputs(next));
    if (!touched.intent) setValue("intent", next.defaultIntent);
    if (!touched.informationNeeded) setValue("informationNeeded", next.informationNeeded);
  }

  function setInput(key: string, value: string | string[]) {
    setValue("templateInputs", { ...values.templateInputs, [key]: value });
  }

  const parsedInputs = template.inputSchema.safeParse(values.templateInputs);
  const suggestedTitle = parsedInputs.success ? template.title(parsedInputs.data) : "";
  const suggestedSlug = parsedInputs.success ? template.slug(parsedInputs.data) : "";

  const suggestions: Record<string, string[]> = { service: website.services, location: website.targetLocations };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Page type</CardTitle>
          <CardDescription>The template decides what information the page needs.</CardDescription>
        </CardHeader>
        <CardContent>
          <fieldset>
            <legend className="sr-only">Page type</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {PAGE_TEMPLATES.map((t) => (
                <label
                  key={t.key}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm transition-colors hover:bg-muted/50",
                    "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                    values.templateKey === t.key && "border-primary bg-primary/5",
                  )}
                >
                  <input
                    type="radio"
                    name="templateKey"
                    value={t.key}
                    checked={values.templateKey === t.key}
                    onChange={() => chooseTemplate(t.key)}
                    disabled={pending}
                    className="sr-only"
                  />
                  <span className="font-medium">{t.name}</span>
                  <span className="text-muted-foreground">{t.description}</span>
                  <span className="text-xs text-muted-foreground italic">e.g. {t.example}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What the page is about</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {template.fields.map((field) => {
            const id = `input-${field.key}`;
            const error = errors[`templateInputs.${field.key}`];
            const value = values.templateInputs[field.key];
            const list = suggestions[field.key];
            return (
              <FormField
                key={`${template.key}-${field.key}`}
                id={id}
                label={field.label}
                required={field.required}
                hint={field.hint}
                error={error}
                className={field.type === "textarea" ? "sm:col-span-2" : undefined}
              >
                {field.type === "list" ? (
                  <TagInput
                    id={id}
                    value={Array.isArray(value) ? value : []}
                    onChange={(v) => setInput(field.key, v)}
                    placeholder={field.placeholder}
                    maxItems={field.maxItems}
                    maxLength={field.maxLength}
                    disabled={pending}
                    {...fieldA11y(id, error, field.hint)}
                  />
                ) : field.type === "textarea" ? (
                  <Textarea
                    id={id}
                    value={typeof value === "string" ? value : ""}
                    onChange={(e) => setInput(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    maxLength={field.maxLength}
                    disabled={pending}
                    {...fieldA11y(id, error, field.hint)}
                  />
                ) : (
                  <>
                    <Input
                      id={id}
                      value={typeof value === "string" ? value : ""}
                      onChange={(e) => setInput(field.key, e.target.value)}
                      placeholder={field.placeholder}
                      maxLength={field.maxLength}
                      list={list?.length ? `${id}-suggestions` : undefined}
                      disabled={pending}
                      {...fieldA11y(id, error, field.hint)}
                    />
                    {list?.length ? (
                      <datalist id={`${id}-suggestions`}>
                        {list.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    ) : null}
                  </>
                )}
              </FormField>
            );
          })}

          <FormField
            id="title"
            label="Page title"
            hint={suggestedTitle ? `Leave blank to use "${suggestedTitle}".` : "Leave blank to generate one from the fields above."}
            error={errors.title}
            className="sm:col-span-2"
          >
            <Input
              id="title"
              value={values.title}
              onChange={(e) => setValue("title", e.target.value)}
              placeholder={suggestedTitle}
              maxLength={200}
              disabled={pending}
              {...fieldA11y("title", errors.title, "hint")}
            />
          </FormField>
          {suggestedSlug && (
            <p className="-mt-3 text-xs text-muted-foreground sm:col-span-2">
              Suggested URL: <span className="font-mono">/{suggestedSlug}</span>
            </p>
          )}
          <FormField
            id="summary"
            label="Angle"
            hint="What makes this page useful, or anything specific it must cover."
            error={errors.summary}
            className="sm:col-span-2"
          >
            <Textarea
              id="summary"
              value={values.summary}
              onChange={(e) => setValue("summary", e.target.value)}
              rows={3}
              maxLength={2000}
              disabled={pending}
              {...fieldA11y("summary", errors.summary, "hint")}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Audience and intent</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <FormField
            id="targetAudience"
            label="Who the page is for"
            error={errors.targetAudience}
            className="sm:col-span-2"
          >
            <Textarea
              id="targetAudience"
              value={values.targetAudience}
              onChange={(e) => setValue("targetAudience", e.target.value)}
              rows={2}
              maxLength={1000}
              disabled={pending}
              {...fieldA11y("targetAudience", errors.targetAudience)}
            />
          </FormField>
          <FormField
            id="intent"
            label="Search intent"
            required
            hint={INTENT_DESCRIPTIONS[values.intent]}
            error={errors.intent}
          >
            <NativeSelect
              id="intent"
              value={values.intent}
              onChange={(e) => {
                setTouched((t) => ({ ...t, intent: true }));
                setValue("intent", e.target.value as SearchIntent);
              }}
              options={intentOptions}
              disabled={pending}
              {...fieldA11y("intent", errors.intent, "hint")}
            />
          </FormField>
          {canPrioritize && (
            <FormField id="priority" label="Priority" required error={errors.priority}>
              <NativeSelect
                id="priority"
                value={values.priority}
                onChange={(e) => setValue("priority", e.target.value as OpportunityPriority)}
                options={priorityOptions}
                disabled={pending}
              />
            </FormField>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Information needed</CardTitle>
          <CardDescription>
            What a writer needs before starting. Pre-filled from the {template.name} template.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormField id="informationNeeded" label="Checklist" error={errors.informationNeeded}>
            <TagInput
              id="informationNeeded"
              value={values.informationNeeded}
              onChange={(v) => {
                setTouched((t) => ({ ...t, informationNeeded: true }));
                setValue("informationNeeded", v);
              }}
              placeholder="Add an item and press Enter"
              maxLength={300}
              disabled={pending}
              {...fieldA11y("informationNeeded", errors.informationNeeded)}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Keywords</CardTitle>
          <CardDescription>Group the search terms this page should rank for.</CardDescription>
        </CardHeader>
        <CardContent>
          <KeywordPicker
            keywords={keywords}
            selectedIds={values.keywordIds}
            primaryId={values.primaryKeywordId}
            onChange={(ids, primary) => {
              setValue("keywordIds", ids);
              setValue("primaryKeywordId", primary);
            }}
            disabled={pending}
            error={errors.keywordIds ?? errors.primaryKeywordId}
          />
        </CardContent>
      </Card>

      <FormError message={formError} />
      <FormActions
        pending={pending}
        submitLabel={props.mode === "create" ? "Create opportunity" : "Save changes"}
        pendingLabel={props.mode === "create" ? "Creating…" : "Saving…"}
        onCancel={() => router.back()}
      />
    </form>
  );
}
