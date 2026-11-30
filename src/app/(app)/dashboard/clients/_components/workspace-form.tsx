"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormActions, FormError } from "@/components/forms/form-actions";
import { FormField, fieldA11y } from "@/components/forms/form-field";
import { useActionForm } from "@/hooks/use-action-form";
import { workspaceInputSchema } from "@/lib/validation/website";
import { createWorkspaceAction, updateWorkspaceAction } from "../actions";

type WorkspaceFormProps =
  | { mode: "create"; initialValues?: undefined; workspaceId?: undefined }
  | { mode: "edit"; workspaceId: string; initialValues: { name: string; description: string } };

export function WorkspaceForm(props: WorkspaceFormProps) {
  const router = useRouter();
  const { values, setValue, fieldErrors, formError, pending, handleSubmit } = useActionForm({
    initialValues: props.initialValues ?? { name: "", description: "" },
    schema: workspaceInputSchema,
    submit: (v) => (props.mode === "create" ? createWorkspaceAction(v) : updateWorkspaceAction(props.workspaceId, v)),
    onSuccess: ({ id }) => {
      toast.success(props.mode === "create" ? `Added ${values.name.trim()}` : "Changes saved");
      router.push(`/dashboard/clients/${id}`);
    },
  });

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <Card>
        <CardContent className="space-y-5">
          <FormField id="name" label="Business name" required error={fieldErrors.name}>
            <Input
              id="name"
              value={values.name}
              onChange={(e) => setValue("name", e.target.value)}
              maxLength={100}
              autoFocus={props.mode === "create"}
              {...fieldA11y("name", fieldErrors.name)}
            />
          </FormField>
          <FormField
            id="description"
            label="Notes"
            hint="Internal notes about this business, such as goals or contacts. Only your team sees this."
            error={fieldErrors.description}
          >
            <Textarea
              id="description"
              value={values.description ?? ""}
              onChange={(e) => setValue("description", e.target.value)}
              rows={4}
              maxLength={2000}
              {...fieldA11y("description", fieldErrors.description, "hint")}
            />
          </FormField>
        </CardContent>
      </Card>
      <FormError message={formError} />
      <FormActions
        pending={pending}
        submitLabel={props.mode === "create" ? "Add business" : "Save changes"}
        pendingLabel={props.mode === "create" ? "Adding…" : "Saving…"}
        onCancel={() => router.back()}
      />
    </form>
  );
}
