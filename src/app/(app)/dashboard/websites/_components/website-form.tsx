"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormActions, FormError } from "@/components/forms/form-actions";
import { FormField, fieldA11y } from "@/components/forms/form-field";
import { NativeSelect } from "@/components/forms/native-select";
import { TagInput } from "@/components/forms/tag-input";
import { CMS_OPTIONS, COUNTRIES, LANGUAGES } from "@/config/website-options";
import { useActionForm } from "@/hooks/use-action-form";
import { websiteInputSchema } from "@/lib/validation/website";
import { createWebsiteAction, updateWebsiteAction } from "../actions";
import { EMPTY_WEBSITE_VALUES, type WebsiteFormValues } from "./website-form-values";

type WebsiteFormProps =
  | { mode: "create"; workspaceId: string; initialValues?: undefined; websiteId?: undefined }
  | { mode: "edit"; websiteId: string; initialValues: WebsiteFormValues; workspaceId?: undefined };

const languageOptions = LANGUAGES.map((l) => ({ value: l.code, label: l.label }));
const countryOptions = COUNTRIES.map((c) => ({ value: c.code, label: c.label }));

export function WebsiteForm(props: WebsiteFormProps) {
  const router = useRouter();
  const { values, setValue, fieldErrors: errors, formError, pending, handleSubmit } = useActionForm({
    initialValues: props.initialValues ?? EMPTY_WEBSITE_VALUES,
    schema: websiteInputSchema,
    submit: (v) =>
      props.mode === "create" ? createWebsiteAction(props.workspaceId, v) : updateWebsiteAction(props.websiteId, v),
    onSuccess: ({ id }) => {
      toast.success(props.mode === "create" ? "Website added" : "Changes saved");
      router.push(`/dashboard/websites/${id}`);
    },
  });

  const text = (key: keyof WebsiteFormValues) => ({
    id: key,
    value: values[key] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setValue(key, e.target.value),
    disabled: pending,
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Website</CardTitle>
          <CardDescription>Where the site lives and what it runs on.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <FormField id="name" label="Website name" required error={errors.name}>
            <Input {...text("name")} maxLength={100} placeholder="Northwind Dental" {...fieldA11y("name", errors.name)} />
          </FormField>
          <FormField
            id="url"
            label="Domain"
            required
            hint="For example northwind.com or https://northwind.com/blog"
            error={errors.url}
          >
            <Input
              {...text("url")}
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="northwind.com"
              {...fieldA11y("url", errors.url, "hint")}
            />
          </FormField>
          <FormField id="platform" label="CMS" required error={errors.platform}>
            <NativeSelect {...text("platform")} options={CMS_OPTIONS} {...fieldA11y("platform", errors.platform)} />
          </FormField>
          <FormField id="language" label="Preferred language" required error={errors.language}>
            <NativeSelect {...text("language")} options={languageOptions} {...fieldA11y("language", errors.language)} />
          </FormField>
          <FormField
            id="country"
            label="Primary market"
            required
            hint="Used as the default country for keyword research."
            error={errors.country}
          >
            <NativeSelect {...text("country")} options={countryOptions} {...fieldA11y("country", errors.country, "hint")} />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Business</CardTitle>
          <CardDescription>What the business does and who it serves.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <FormField id="industry" label="Industry" error={errors.industry}>
            <Input {...text("industry")} maxLength={100} placeholder="Dental clinic" {...fieldA11y("industry", errors.industry)} />
          </FormField>
          <FormField
            id="businessDescription"
            label="Business description"
            className="sm:col-span-2"
            error={errors.businessDescription}
          >
            <Textarea
              {...text("businessDescription")}
              rows={4}
              maxLength={2000}
              placeholder="A family dental practice offering general, cosmetic and emergency dentistry since 2004."
              {...fieldA11y("businessDescription", errors.businessDescription)}
            />
          </FormField>
          <FormField id="targetAudience" label="Target audience" className="sm:col-span-2" error={errors.targetAudience}>
            <Textarea
              {...text("targetAudience")}
              rows={3}
              maxLength={1000}
              placeholder="Families and working professionals within 20 minutes of downtown."
              {...fieldA11y("targetAudience", errors.targetAudience)}
            />
          </FormField>
          <FormField id="services" label="Services" hint="Press Enter or comma after each one." error={errors.services}>
            <TagInput
              id="services"
              value={values.services}
              onChange={(v) => setValue("services", v)}
              placeholder="Teeth whitening"
              disabled={pending}
              {...fieldA11y("services", errors.services, "hint")}
            />
          </FormField>
          <FormField
            id="targetLocations"
            label="Target locations"
            hint="Cities, regions or countries."
            error={errors.targetLocations}
          >
            <TagInput
              id="targetLocations"
              value={values.targetLocations}
              onChange={(v) => setValue("targetLocations", v)}
              placeholder="Austin, TX"
              disabled={pending}
              {...fieldA11y("targetLocations", errors.targetLocations, "hint")}
            />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Brand</CardTitle>
          <CardDescription>How content for this site should sound, and what it may claim.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <FormField
            id="brandVoice"
            label="Brand voice"
            hint="Tone, words to use or avoid, and anything else a writer should know."
            error={errors.brandVoice}
          >
            <Textarea
              {...text("brandVoice")}
              rows={4}
              maxLength={1000}
              placeholder="Warm and reassuring, never salesy. Plain English; avoid clinical jargon."
              {...fieldA11y("brandVoice", errors.brandVoice, "hint")}
            />
          </FormField>
          <FormField
            id="approvedFacts"
            label="Approved facts"
            hint="Specific claims generated content may make, such as prices, years in business, licences, guarantees, phone number or opening hours. Anything not listed is left as a placeholder for you to fill in."
            error={errors.approvedFacts}
          >
            <TagInput
              id="approvedFacts"
              value={values.approvedFacts}
              onChange={(v) => setValue("approvedFacts", v)}
              placeholder="Family-owned since 2004"
              maxItems={50}
              maxLength={300}
              disabled={pending}
              {...fieldA11y("approvedFacts", errors.approvedFacts, "hint")}
            />
          </FormField>
        </CardContent>
      </Card>

      <FormError message={formError} />
      <FormActions
        pending={pending}
        submitLabel={props.mode === "create" ? "Add website" : "Save changes"}
        pendingLabel={props.mode === "create" ? "Adding…" : "Saving…"}
        onCancel={() => router.back()}
      />
    </form>
  );
}
